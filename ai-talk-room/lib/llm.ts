import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { PROVIDERS } from "./providers";
import { Member, ProviderId } from "./types";
import { secret } from "./keys";

/** Claude 기본 모델 (멤버 설정에서 모델을 지정하면 그것을 사용) */
export const CLAUDE_DEFAULT = process.env.CLAUDE_MODEL || "claude-opus-5-5";

type Route = "direct" | "openrouter";

/** 이 회사 AI를 부를 수 있는지: 자체 키 → direct, 없으면 OpenRouter 키로 우회 */
export function routeOf(p: ProviderId): Route | null {
  if (p === "external") return null; // 외부 AI는 공유 게시판으로만 참여
  if (secret(PROVIDERS[p].envKey)) return "direct";
  if (p === "anthropic") {
    return process.env.ANTHROPIC_AUTH_TOKEN ? "direct" : null; // Claude 는 공식 SDK로만 호출
  }
  if (p === "openrouter") return null;
  // 자체 키 없는 회사를 OpenRouter(유료)로 대신 부르는 건 OPENROUTER_FOR_ALL=1 일 때만 (실수로 요금 나가는 것 방지)
  if (secret("OPENROUTER_API_KEY") && process.env.OPENROUTER_FOR_ALL === "1" && PROVIDERS[p].openrouterPrefix) return "openrouter";
  return null;
}

export function availability(): Record<ProviderId, Route | null> {
  const out = {} as Record<ProviderId, Route | null>;
  for (const p of Object.keys(PROVIDERS) as ProviderId[]) out[p] = routeOf(p);
  return out;
}

/** 키가 하나도 없으면 데모 모드(가짜 응답) */
export function isDemo() {
  return (Object.entries(availability()) as [ProviderId, Route | null][]).every(([p, r]) => p === "external" || r === null);
}

// ───────────── 클라이언트 ─────────────
let anthropic: { key: string; client: Anthropic } | null = null;
function claude() {
  const key = secret("ANTHROPIC_API_KEY") ?? "";
  if (!anthropic || anthropic.key !== key) anthropic = { key, client: key ? new Anthropic({ apiKey: key }) : new Anthropic() };
  return anthropic.client;
}

const compatClients = new Map<string, OpenAI>();
function compat(p: ProviderId): OpenAI {
  const route = routeOf(p);
  const useOR = route === "openrouter" || p === "openrouter";
  const apiKey = useOR ? secret("OPENROUTER_API_KEY") : secret(PROVIDERS[p].envKey);
  const key = `${useOR ? "openrouter" : p}:${apiKey}`;
  let c = compatClients.get(key);
  if (!c) {
    c = new OpenAI({
      apiKey,
      // XXX_BASE_URL 환경변수로 주소를 바꿀 수 있음 (프록시·호환 서버용)
      baseURL: useOR
        ? process.env.OPENROUTER_BASE_URL || PROVIDERS.openrouter.baseURL
        : process.env[PROVIDERS[p].envKey.replace("_API_KEY", "_BASE_URL")] || PROVIDERS[p].baseURL,
      defaultHeaders: useOR ? { "X-Title": "AI Talk Room" } : undefined,
    });
    compatClients.set(key, c);
  }
  return c;
}

// ───────────── 모델 목록 / 자동 선택 ─────────────
const EXCLUDE: Partial<Record<ProviderId, RegExp>> = {
  openai: /(mini|nano|audio|realtime|transcribe|tts|image|search|codex|instruct|oss|vision|preview|rosalind|embedding|moderation|-\d{4}-\d{2}-\d{2})/,
  gemini: /(lite|preview|exp|image|tts|live|embedding|aqa|gemma|learnlm|veo|imagen|native)/,
  xai: /(image|vision|imagine|code|mini|beta)/,
  groq: /(whisper|tts|guard|playai|orpheus|distil|compound|allam)/,
  openrouter: /(lyria|image|audio|embed|tts|whisper)/,
};
const INCLUDE: Partial<Record<ProviderId, RegExp>> = {
  openai: /^gpt-\d/,
  gemini: /^gemini-[\d.]+-(flash|pro)/,
  xai: /^grok-\d/,
  anthropic: /^claude-/,
};

function versionKey(id: string) {
  return (id.match(/\d+(\.\d+)?/g) ?? []).map(Number);
}
function cmpVersion(a: string, b: string) {
  const va = versionKey(a);
  const vb = versionKey(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (vb[i] ?? -1) - (va[i] ?? -1);
    if (d) return d;
  }
  return a.length - b.length;
}

const modelCache = new Map<string, { at: number; ids: string[] }>();

/** 이 회사에서 쓸 수 있는 채팅 모델 목록 (추천순) */
export async function listModels(p: ProviderId): Promise<string[]> {
  const route = routeOf(p);
  if (!route) return PROVIDERS[p].fixedModels ?? [];
  const cacheKey = `${p}:${route}`;
  const hit = modelCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.ids;

  let ids: string[] = [];
  try {
    if (p === "anthropic") {
      for await (const m of claude().models.list()) ids.push(m.id);
    } else if (PROVIDERS[p].fixedModels && route === "direct") {
      ids = [...PROVIDERS[p].fixedModels!];
    } else {
      const all: string[] = [];
      const free: string[] = [];
      for await (const m of compat(p).models.list()) {
        const id = String(m.id).replace(/^models\//, "");
        all.push(id);
        const pr = (m as unknown as { pricing?: { prompt?: string; completion?: string } }).pricing;
        if (id.endsWith(":free") || (pr && Number(pr.prompt) === 0 && Number(pr.completion) === 0)) free.push(id);
      }
      if (p === "openrouter") {
        // 무료 모델을 앞에, 그다음 유료 모델
        const exc = EXCLUDE.openrouter!;
        const f = free.filter((x) => !exc.test(x) && x !== "openrouter/free").sort((a, b) => cmpVersion(a, b));
        const out = [...f, ...(free.includes("openrouter/free") ? ["openrouter/free"] : []), ...all.filter((x) => !free.includes(x)).sort()];
        modelCache.set(cacheKey, { at: Date.now(), ids: out });
        return out;
      }
      if (route === "openrouter") {
        const pre = PROVIDERS[p].openrouterPrefix!;
        ids = all.filter((x) => x.startsWith(pre));
      } else ids = all;
    }
  } catch {
    ids = PROVIDERS[p].fixedModels ?? [];
  }

  const bare = (x: string) => x.replace(/^[^/]+\//, "");
  const inc = INCLUDE[p];
  const exc = EXCLUDE[p];
  const good = ids.filter((x) => (!inc || inc.test(bare(x))) && (!exc || !exc.test(bare(x))));
  const rest = ids.filter((x) => !good.includes(x));
  const fixed = PROVIDERS[p].fixedModels;
  const sorted = fixed && route === "direct" ? good : [...good].sort((a, b) => cmpVersion(bare(a), bare(b)));
  // Claude 기본 모델은 맨 앞으로
  if (p === "anthropic") {
    const i = sorted.indexOf(CLAUDE_DEFAULT);
    if (i > 0) sorted.unshift(...sorted.splice(i, 1));
  }
  const out = [...sorted, ...rest.sort()];
  modelCache.set(cacheKey, { at: Date.now(), ids: out });
  return out;
}

export async function resolveModel(m: Member): Promise<string> {
  const route = routeOf(m.provider);
  if (m.model) {
    const want = route === "openrouter" && m.provider !== "openrouter" && !m.model.includes("/") ? PROVIDERS[m.provider].openrouterPrefix + m.model : m.model;
    // "qwen", "gemma" 처럼 일부만 적었으면 목록에서 맞는 모델을 찾는다 (무료·최신 우선)
    const list = await listModels(m.provider);
    if (!list.length || list.includes(want)) return want;
    const q = m.model.toLowerCase();
    return list.find((x) => x.toLowerCase().includes(q)) ?? want;
  }
  if (m.provider === "anthropic") return CLAUDE_DEFAULT;
  if (route === "direct" && PROVIDERS[m.provider].fixedModels) return PROVIDERS[m.provider].fixedModels![0];
  const list = await listModels(m.provider);
  if (list[0]) return list[0];
  throw new Error(`${PROVIDERS[m.provider].label}: 사용할 모델을 찾지 못했어요. 멤버 설정에서 모델을 직접 골라 주세요.`);
}

// ───────────── 호출 ─────────────
type Effort = "low" | "medium" | "high";
export interface CallOpts {
  system: string;
  user: string;
  effort?: Effort;
  maxTokens?: number;
}

const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

function label(m: Member) {
  return `${m.name}(${PROVIDERS[m.provider].label})`;
}

function wrap(m: Member, e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e);
  return new Error(`${label(m)} 호출 실패: ${msg.slice(0, 300)}`);
}

/** 글자 단위 스트리밍 → 최종 텍스트 */
export async function streamText(m: Member, opts: CallOpts, onDelta: (t: string) => void): Promise<string> {
  if (!routeOf(m.provider)) throw new Error(`${label(m)}의 API 키가 없어요 (${PROVIDERS[m.provider].envKey})`);
  const model = await resolveModel(m);
  try {
    if (m.provider === "anthropic") {
      const stream = claude().beta.messages.stream({
        model,
        max_tokens: opts.maxTokens ?? 16000,
        ...FALLBACK,
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        output_config: { effort: opts.effort ?? "medium" },
        messages: [{ role: "user", content: opts.user }],
      });
      stream.on("text", (t) => onDelta(t));
      const msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") throw new Error("응답을 거절했어요");
      return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    }
    const isOpenAI = m.provider === "openai" && routeOf(m.provider) === "direct";
    const stream = await compat(m.provider).chat.completions.create({
      model,
      stream: true,
      ...(isOpenAI ? { max_completion_tokens: opts.maxTokens ?? 16000 } : { max_tokens: opts.maxTokens ?? 8000 }),
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
    });
    let out = "";
    for await (const chunk of stream) {
      const t = chunk.choices?.[0]?.delta?.content;
      if (t) {
        out += t;
        onDelta(t);
      }
    }
    return out;
  } catch (e) {
    throw wrap(m, e);
  }
}

function extractJson(text: string) {
  const t = text.replace(/```(?:json)?/g, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("JSON이 없어요");
  return JSON.parse(t.slice(a, b + 1));
}

/** 구조화된(JSON) 답 받기 */
export async function jsonCall<T>(m: Member, opts: CallOpts & { schema: Record<string, unknown> }): Promise<T> {
  if (!routeOf(m.provider)) throw new Error(`${label(m)}의 API 키가 없어요 (${PROVIDERS[m.provider].envKey})`);
  const model = await resolveModel(m);
  let text = "";
  try {
    if (m.provider === "anthropic") {
      const stream = claude().beta.messages.stream({
        model,
        max_tokens: opts.maxTokens ?? 16000,
        ...FALLBACK,
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema: opts.schema } },
        messages: [{ role: "user", content: opts.user }],
      });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") throw new Error("응답을 거절했어요");
      text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return JSON.parse(text) as T;
    }
    const system = `${opts.system}\n\n## 출력 규칙\n아래 JSON 스키마에 맞는 JSON 객체 하나만 출력해. 코드블록·설명·인사말 금지.\n${JSON.stringify(opts.schema)}`;
    text = await streamText(m, { ...opts, system }, () => {});
    return extractJson(text) as T;
  } catch (e) {
    if (text) throw new Error(`${label(m)}의 JSON 응답을 해석하지 못했어요: ${text.slice(0, 150)}`);
    throw e instanceof Error && e.message.includes("호출 실패") ? e : wrap(m, e);
  }
}
