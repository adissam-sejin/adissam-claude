import Anthropic from "@anthropic-ai/sdk";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

export function isDemo() {
  return !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN;
}

let client: Anthropic | null = null;
function api() {
  if (!client) client = new Anthropic();
  return client;
}

type Effort = "low" | "medium" | "high";

interface CallOpts {
  /** 자주 안 바뀌는 앞부분(페르소나+브랜드) — 프롬프트 캐시 대상 */
  system: string;
  user: string;
  effort?: Effort;
  maxTokens?: number;
}

// 정책상 응답이 거절되면 서버가 자동으로 대체 모델로 이어서 답하도록 fallback 을 켭니다.
const FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

function checkStop(stop: string | null) {
  if (stop === "refusal") throw new Error("모델이 이 요청에 대한 응답을 거절했어요. 표현을 바꿔 다시 요청해 주세요.");
}

/** 글자 단위로 스트리밍하면서 최종 텍스트를 돌려준다 */
export async function streamText(opts: CallOpts, onDelta: (t: string) => void): Promise<string> {
  const stream = api().beta.messages.stream({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    ...FALLBACK,
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    output_config: { effort: opts.effort ?? "medium" },
    messages: [{ role: "user", content: opts.user }],
  });
  stream.on("text", (t) => onDelta(t));
  const msg = await stream.finalMessage();
  checkStop(msg.stop_reason);
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

/** JSON 스키마로 구조화된 답을 받는다 */
export async function jsonCall<T>(opts: CallOpts & { schema: Record<string, unknown> }): Promise<T> {
  const stream = api().beta.messages.stream({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    ...FALLBACK,
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema: opts.schema } },
    messages: [{ role: "user", content: opts.user }],
  });
  const msg = await stream.finalMessage();
  checkStop(msg.stop_reason);
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("AI 응답(JSON)을 해석하지 못했어요: " + text.slice(0, 200));
  }
}
