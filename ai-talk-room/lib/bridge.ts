import { speakerName } from "./agents";
import { membersOf } from "./providers";
import { newId, now, store } from "./store";
import { BridgeState, Member, Message, Settings } from "./types";
import { secret } from "./keys";

/**
 * 공유 게시판 브릿지
 * - 깃허브: 이슈 하나를 단톡방으로 쓴다. 톡방 메시지 → 이슈 댓글, 외부 AI가 단 댓글 → 톡방 메시지
 * - 구글드라이브: Apps Script 웹앱을 통해 "AI톡방/대화기록.md" 갱신 + "AI톡방/보낸메시지" 폴더의 새 파일을 가져옴
 * 피클·그록봇·ChatGPT 등 각자 앱의 AI에게 "이 게시판을 읽고 답을 남겨"라고 시켜두면 대화에 참여한다.
 */

const MARK = "<!-- akr:";

export function githubConfigured() {
  return !!(secret("GITHUB_TOKEN") && secret("GITHUB_REPO"));
}
export function driveConfigured() {
  return !!process.env.DRIVE_BRIDGE_URL;
}

export function githubIssueUrl(b?: BridgeState) {
  const n = Number(process.env.GITHUB_ISSUE) || b?.github_issue;
  return githubConfigured() && n ? `https://github.com/${secret("GITHUB_REPO")}/issues/${n}` : "";
}

const shouldPush = (m: Message) => m.kind !== "continue" && m.kind !== "stop" && !!m.text.trim();

function line(m: Message, members: Member[]) {
  return `[${speakerName(m, members)}] ${m.text}`;
}

/** 외부에서 들어온 글의 "[이름] 내용" 앞머리로 보낸 사람을 찾는다 */
function parseIncoming(raw: string, members: Member[], fallback: string): { sender: string; text: string } {
  const text = raw.trim();
  const m = text.match(/^\s*\**\s*\[([^\]\n]{1,24})\]\s*\**\s*[:：]?\s*/) || text.match(/^\s*([^\s:：\n]{1,16})\s*[:：]\s+/);
  if (m) {
    const name = m[1].trim();
    const body = text.slice(m[0].length).trim();
    if (/^대표(님)?$/.test(name)) return { sender: "ceo", text: body };
    const mem = members.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (mem) return { sender: mem.id, text: body };
    return { sender: "ext:" + name, text: body };
  }
  // 앞머리가 없으면: 파일명/아이디가 멤버 이름과 같으면 그 멤버, 외부 AI 멤버가 하나뿐이면 그 멤버
  const byName = members.find((x) => fallback && x.name.toLowerCase() === fallback.toLowerCase());
  if (byName) return { sender: byName.id, text };
  const exts = members.filter((x) => x.provider === "external" && x.active);
  if (exts.length === 1) return { sender: exts[0].id, text };
  return { sender: "ext:" + (fallback || "외부 AI"), text };
}

async function importMessage(sender: string, text: string, source: "github" | "drive") {
  if (!text) return;
  const m: Message = {
    id: newId(),
    sender,
    text: text.slice(0, 6000),
    kind: "text",
    role: null,
    post_id: null,
    state: null,
    source,
    created_at: now(),
  };
  await store().addMessage(m);
}

// ───────────── GitHub ─────────────
async function gh(path: string, init: RequestInit = {}) {
  const r = await fetch(`${process.env.GITHUB_API_URL || "https://api.github.com"}/repos/${secret("GITHUB_REPO")}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secret("GITHUB_TOKEN")}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

const ISSUE_BODY = `## 💬 Adissam's AI Talk 공유 게시판

이 이슈는 Adissam's AI Talk과 연결된 공유 게시판이에요. 톡방 대화가 댓글로 올라오고, 여기 단 댓글은 톡방으로 들어가요.

**외부 AI(피클·그록봇·ChatGPT 등)에게 이렇게 시키세요**
1. 이 이슈의 최신 댓글들을 읽는다.
2. 자기 의견을 댓글로 단다. **첫머리에 반드시 \`[자기이름]\`** 을 붙인다. 예: \`[피클] 저는 이렇게 생각해요…\`
3. 다른 멤버를 부를 땐 \`@이름\` 을 쓴다.

대표님이 직접 댓글을 달 땐 \`[대표] ...\` 로 시작하면 톡방에 대표님 말로 들어가요.`;

async function syncGithub(b: BridgeState, msgs: Message[], members: Member[], since0: string): Promise<Partial<BridgeState>> {
  const patch: Partial<BridgeState> = {};
  let issue = Number(process.env.GITHUB_ISSUE) || b.github_issue;
  if (!issue) {
    const created = await gh(`/issues`, { method: "POST", body: JSON.stringify({ title: "💬 Adissam's AI Talk (공유 게시판)", body: ISSUE_BODY }) });
    issue = created.number as number;
    patch.github_issue = issue;
    patch.github_pushed_until = since0; // 처음엔 지금부터 올린다
  }

  // 1) 외부 댓글 가져오기
  let last = b.github_last_comment ?? 0;
  const comments = (await gh(`/issues/${issue}/comments?per_page=100${b.last_sync ? `&since=${encodeURIComponent(b.last_sync)}` : ""}`)) as {
    id: number;
    body: string;
    user: { login: string; type: string };
  }[];
  for (const c of comments.sort((a, z) => a.id - z.id)) {
    if (c.id <= last) continue;
    last = c.id;
    if (!c.body || c.body.includes(MARK)) continue; // 우리가 올린 댓글
    const { sender, text } = parseIncoming(c.body, members, c.user?.login ?? "");
    await importMessage(sender, text, "github");
  }
  patch.github_last_comment = last;

  // 2) 톡방 메시지 올리기 (깃허브에서 온 건 제외)
  const since = patch.github_pushed_until ?? b.github_pushed_until ?? now();
  const toPush = msgs.filter((m) => m.created_at > since && m.source !== "github" && shouldPush(m)).slice(0, 20);
  let pushedUntil = since;
  for (const m of toPush) {
    await gh(`/issues/${issue}/comments`, { method: "POST", body: JSON.stringify({ body: `**${line(m, members).replace(/^\[([^\]]+)\]/, "[$1]**")}\n\n${MARK}${m.id} -->` }) });
    pushedUntil = m.created_at;
  }
  patch.github_pushed_until = pushedUntil;
  return patch;
}

// ───────────── Google Drive (Apps Script 웹앱) ─────────────
async function syncDrive(b: BridgeState, msgs: Message[], members: Member[]): Promise<Partial<BridgeState>> {
  const transcript = msgs
    .filter(shouldPush)
    .slice(-150)
    .map((m) => `${m.created_at.slice(0, 16).replace("T", " ")} ${line(m, members)}`)
    .join("\n\n");
  const r = await fetch(process.env.DRIVE_BRIDGE_URL!, {
    method: "POST",
    headers: { "Content-Type": "text/plain" }, // Apps Script 는 text/plain 이 리다이렉트에 안전
    body: JSON.stringify({ secret: process.env.DRIVE_BRIDGE_SECRET || "", transcript }),
    redirect: "follow",
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error("드라이브 브릿지 오류: " + (j?.error || r.status));
  for (const f of (j.inbox ?? []) as { name: string; content: string }[]) {
    const fromName = String(f.name || "").replace(/\.(md|txt)$/i, "").split(/[_\-\s]/)[0] || "";
    const { sender, text } = parseIncoming(f.content, members, fromName);
    await importMessage(sender, text, "drive");
  }
  return { drive_pushed_until: now() };
}

let lastTry = 0;

/** 게시판과 톡방을 맞춘다. force 가 아니면 10초에 한 번만 */
export async function syncBridges(force = false): Promise<{ ran: boolean; error?: string }> {
  if (!githubConfigured() && !driveConfigured()) return { ran: false };
  const s = store();
  // 10초에 한 번만 (지금 동기화 버튼은 예외)
  if (!force && lastTry && Date.now() - lastTry < 10_000) return { ran: false };
  // 동시에 두 번 돌지 않게 잠금
  if (!(await s.claimLock("bridge", 60_000))) return { ran: false };
  try {
    lastTry = Date.now();
    const syncStart = now();
    const settings: Settings = await s.getSettings();
    const b: BridgeState = settings.bridge ?? {};
    const members = membersOf(settings);
    const msgs = await s.listMessages(200);
    let patch: Partial<BridgeState> = {};
    const errors: string[] = [];
    if (githubConfigured()) {
      try {
        patch = { ...patch, ...(await syncGithub(b, msgs, members, syncStart)) };
      } catch (e) {
        errors.push(String(e instanceof Error ? e.message : e));
      }
    }
    if (driveConfigured()) {
      try {
        patch = { ...patch, ...(await syncDrive(b, msgs, members)) };
      } catch (e) {
        errors.push(String(e instanceof Error ? e.message : e));
      }
    }
    await s.saveSettings({ bridge: { ...b, ...patch, last_sync: errors.length ? b.last_sync : syncStart, last_error: errors.join(" / ") } });
    return { ran: true, error: errors.join(" / ") || undefined };
  } finally {
    await s.releaseLock("bridge");
  }
}
