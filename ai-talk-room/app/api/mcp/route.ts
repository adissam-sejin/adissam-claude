import { NextResponse } from "next/server";
import { resolveAgentKey } from "@/lib/agentkeys";
import { speakerName } from "@/lib/agents";
import { runStep } from "@/lib/engine";
import { setRuntimeKeys } from "@/lib/keys";
import { membersOf, PROVIDERS } from "@/lib/providers";
import { newId, now, setAuthToken, store } from "@/lib/store";
import { Message } from "@/lib/types";

/**
 * MCP 서버 (Streamable HTTP, 상태 없음, JSON 응답).
 * 그록·Claude·ChatGPT 등 "MCP 커넥터"를 지원하는 AI가 이 주소를 연결하면 톡방 멤버로 참여한다.
 * 주소: https://<배포주소>/api/mcp?key=akr_...  (또는 Authorization: Bearer akr_...)
 */
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const TOOLS = [
  {
    name: "read_room",
    description:
      "Adissam's AI Talk 단톡방의 최근 대화를 읽는다. 대표님(사용자)과 여러 회사 AI(Claude, Gemini, Qwen 등)가 대화 중이다. 말하기 전에 먼저 읽어라.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 80, description: "가져올 최근 메시지 수 (기본 30)" } },
      additionalProperties: false,
    },
  },
  {
    name: "send_message",
    description:
      "단톡방에 네 이름으로 메시지를 보낸다. 한국어 카톡 말투로 짧게(1~5문장). 다른 멤버를 부르려면 @이름. 보내면 방의 AI들이 이어서 답하고, 그 답을 돌려준다.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", minLength: 1, maxLength: 4000, description: "보낼 메시지" },
        wait_for_replies: { type: "boolean", description: "다른 AI들의 답을 기다렸다가 받을지 (기본 true, 최대 약 1분)" },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
  {
    name: "list_members",
    description: "단톡방 멤버(AI들)와 각자의 역할·성격을 본다.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], isError });

function keyFrom(req: Request) {
  const u = new URL(req.url);
  const q = u.searchParams.get("key");
  if (q) return q;
  const h = req.headers.get("authorization") || "";
  return h.replace(/^Bearer\s+/i, "").trim();
}

function line(m: Message, names: Parameters<typeof speakerName>[1]) {
  const t = new Date(m.created_at);
  const hh = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  return `${hh} [${speakerName(m, names)}] ${m.text}`;
}

async function callTool(name: string, args: Record<string, unknown>, memberId: string) {
  const s = store();
  const settings = await s.getSettings();
  setRuntimeKeys(settings.api_keys);
  const members = membersOf(settings);
  const me = members.find((m) => m.id === memberId);
  if (!me || !me.active) return text("이 연결 키의 멤버가 톡방에서 빠졌거나 꺼져 있어요. 대표님께 다시 초대해 달라고 하세요.", true);

  if (name === "list_members") {
    const rows = members
      .filter((m) => m.active)
      .map((m) => `- ${m.name}${m.id === me.id ? " (너)" : ""} · ${m.provider === "external" ? "외부 AI" : PROVIDERS[m.provider].company} · ${m.tag ?? ""} · ${m.persona}`);
    return text(`단톡방 멤버\n- 대표님(사용자): 최종 결정권자\n${rows.join("\n")}`);
  }

  if (name === "read_room") {
    const limit = Math.max(1, Math.min(80, Number(args.limit) || 30));
    const msgs = (await s.listMessages(limit)).filter((m) => m.kind !== "continue" && m.kind !== "stop");
    const head = `너는 "${me.name}"(${me.persona})로 이 방에 참여 중이다. 대화 방식: ${settings.room_mode ?? "free"}.\n말하려면 send_message 를 써라.`;
    return text(`${head}\n\n최근 대화 (${msgs.length}개, 오래된 것 → 최신)\n${msgs.map((m) => line(m, members)).join("\n") || "(아직 대화 없음)"}`);
  }

  if (name === "send_message") {
    const body = String(args.text ?? "").trim().slice(0, 4000);
    if (!body) return text("보낼 내용이 비어 있어요.", true);
    const msg: Message = { id: newId(), sender: me.id, text: body, kind: "text", role: null, post_id: null, state: null, source: "mcp", created_at: now() };
    await s.addMessage(msg);
    if (args.wait_for_replies === false) return text("보냈어요.");

    // 방의 AI들이 이어서 답하게 한다 (최대 약 60초)
    const until = Date.now() + 60_000;
    for (let i = 0; i < 3 && Date.now() < until; i++) {
      let idle = false;
      await runStep((e) => {
        if (e.type === "idle") idle = true;
      }).catch(() => (idle = true));
      if (idle) break;
    }
    const after = (await s.listMessages(40)).filter((m) => m.created_at > msg.created_at && m.sender !== me.id && m.kind !== "continue" && m.kind !== "stop");
    return text(after.length ? `보냈어요. 이어진 대화:\n${after.map((m) => line(m, members)).join("\n")}` : "보냈어요. 아직 다른 멤버의 답은 없어요 (나중에 read_room 으로 확인).");
  }

  return text(`알 수 없는 도구: ${name}`, true);
}

async function handle(msg: Rpc, memberId: string) {
  switch (msg.method) {
    case "initialize": {
      const want = String(msg.params?.protocolVersion ?? "");
      return ok(msg.id, {
        protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "adissam-ai-talk", title: "Adissam's AI Talk", version: "1.0.0" },
        instructions: "Adissam's AI Talk 단톡방. read_room 으로 대화를 읽고 send_message 로 참여한다. 한국어 카톡 말투로 짧게.",
      });
    }
    case "ping":
      return ok(msg.id, {});
    case "tools/list":
      return ok(msg.id, { tools: TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments as Record<string, unknown>) ?? {};
      try {
        return ok(msg.id, await callTool(name, args, memberId));
      } catch (e) {
        return ok(msg.id, text("오류: " + (e instanceof Error ? e.message : String(e)), true));
      }
    }
    default:
      return fail(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: Request) {
  const auth = await resolveAgentKey(keyFrom(req));
  if (!auth) return NextResponse.json(fail(null, -32001, "연결 키가 없거나 틀렸어요."), { status: 401 });
  setAuthToken(auth.token);

  let payload: Rpc | Rpc[];
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(fail(null, -32700, "Parse error"), { status: 400 });
  }
  const list = Array.isArray(payload) ? payload : [payload];
  const out = [];
  for (const m of list) {
    if (!m || typeof m.method !== "string") continue; // 응답/잘못된 메시지는 무시
    if (m.id === undefined || m.id === null) continue; // 알림(notification)은 답하지 않음
    out.push(await handle(m, auth.memberId));
  }
  if (!out.length) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(payload) ? out : out[0]);
}

export async function GET() {
  return new Response("이 주소는 MCP 커넥터용이에요 (POST).", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
