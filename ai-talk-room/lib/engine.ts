import {
  chatSystem,
  chatUser,
  cleanReply,
  demo,
  DESIGN_SCHEMA,
  DesignResult,
  designerSystem,
  designerUser,
  parseDraft,
  PM_SCHEMA,
  PmResult,
  pmSystem,
  pmUser,
  REVIEW_SCHEMA,
  ReviewResult,
  reviewerSystem,
  reviewerUser,
  teamBlock,
  writerSystem,
  writerUser,
} from "./agents";
import { kakaoNotify } from "./kakao";
import { generateImage, imagePrompt, pickAspect } from "./image";
import { syncBridges } from "./bridge";
import { isDemo, jsonCall, resolveModel, routeOf, streamText } from "./llm";
import { DEFAULT_ROLES, membersOf, mentionedMembers } from "./providers";
import { publish } from "./publish";
import { newId, now, store } from "./store";
import { Member, Message, Platform, PLATFORM_LABEL, Post, PostStatus, Role, Sender, Settings } from "./types";

export type EngineEvent =
  | { type: "message"; message: Message }
  | { type: "stream_start"; message: Message }
  | { type: "delta"; id: string; text: string }
  | { type: "typing"; sender: Sender }
  | { type: "changed" }
  | { type: "idle" }
  | { type: "error"; error: string };

type Emit = (e: EngineEvent) => void;

const MAX_REVISIONS = 2;
const STALE_MS = 5 * 60 * 1000;
const CLAIMED: Partial<Record<PostStatus, PostStatus>> = {
  writing: "drafting",
  checking: "reviewing",
  painting: "designing",
  publishing: "approved",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function say(emit: Emit, sender: Sender, text: string, extra: Partial<Message> = {}) {
  const m: Message = { id: newId(), sender, text, kind: "text", role: null, post_id: null, state: null, created_at: now(), ...extra };
  await store().addMessage(m);
  emit({ type: "message", message: m });
  return m;
}

async function fakeStream(text: string, onDelta: (t: string) => void) {
  for (let i = 0; i < text.length; i += 5) {
    onDelta(text.slice(i, i + 5));
    await sleep(18);
  }
  return text;
}

export function emptyPost(platform: Platform, title: string, brief: string): Post {
  const t = now();
  return {
    id: newId(),
    platform,
    status: "drafting",
    title,
    brief,
    content: "",
    hashtags: [],
    slides: [],
    review_score: null,
    review_notes: "",
    revision_note: "",
    revision_count: 0,
    publish_error: "",
    published_url: "",
    created_at: t,
    updated_at: t,
  };
}

// ───────────── 멤버 / 역할 ─────────────
function usable(m: Member) {
  if (m.provider === "external") return false; // 외부 AI는 차례 없이 게시판으로 답한다
  return m.active && (isDemo() || !!routeOf(m.provider));
}

const isPainter = (m: Member) => m.kind === "image";

export function activeMembers(s: Settings) {
  return membersOf(s).filter(usable);
}

/** 역할 담당 AI. 지정한 AI를 못 쓰면 쓸 수 있는 첫 멤버로 대체 */
export function memberForRole(s: Settings, role: Exclude<Role, "publisher">): Member | null {
  const all = membersOf(s);
  const want = s.roles?.[role] ?? DEFAULT_ROLES[role];
  const m = all.find((x) => x.id === want);
  if (m && usable(m)) return m;
  return all.find(usable) ?? null;
}

// ───────────── 대화 라운드 계산 ─────────────
interface ChatPlan {
  next: Member;
  left: number;
}

/** 마지막 대표 메시지(또는 계속/멈춤) 이후 누가 말할 차례인지 */
export function planChat(messages: Message[], s: Settings): ChatPlan | null {
  const members = activeMembers(s);
  if (!members.length) return null;
  let anchorIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if ((m.sender === "ceo" && m.kind === "text") || m.kind === "continue" || m.kind === "stop" || (m.source && m.kind === "text")) {
      anchorIdx = i;
      break;
    }
  }
  if (anchorIdx < 0) return null;
  const anchor = messages[anchorIdx];
  if (anchor.kind === "stop") return null;

  const ids = new Set(members.map((m) => m.id));
  const after = messages.slice(anchorIdx + 1);
  const replies = after.filter((m) => ids.has(m.sender) && !m.role && (m.kind === "text" || m.kind === "image"));

  // 대표님이 특정 AI를 불렀으면 그 AI들만 한 번씩 답한다
  const fromBoard = !!anchor.source && anchor.sender !== "ceo";
  // 그림 AI는 대표님이 직접 불렀을 때만 (사용량 아끼기)
  const called = (anchor.sender === "ceo" || fromBoard ? mentionedMembers(anchor.text, members) : []).filter((m) => !isPainter(m) || anchor.sender === "ceo");
  const talkers = members.filter((m) => !isPainter(m));
  // 외부 AI(게시판)가 말하면 우리 AI들은 2번만 반응 (무한 핑퐁 방지)
  const maxTurns = Math.max(1, Math.min(s.max_turns ?? 6, 30));
  const budget = called.length ? called.length : fromBoard ? Math.min(2, maxTurns) : maxTurns;
  if (replies.length >= budget) return null;
  const left = budget - replies.length;
  const spoken = new Set(replies.map((r) => r.sender));

  if (called.length) {
    const next = called.find((m) => !spoken.has(m.id));
    return next ? { next, left } : null;
  }

  if (!talkers.length) return null;
  // 직전 발언이 다른 AI를 @불렀으면 그 AI가 답한다
  const last = replies[replies.length - 1];
  if (last) {
    const tagged = mentionedMembers(last.text, talkers).filter((m) => m.id !== last.sender);
    if (tagged[0]) return { next: tagged[0], left };
  }
  // 아직 말 안 한 AI 순서대로, 다 했으면 가장 오래 쉰 AI
  const fresh = talkers.find((m) => !spoken.has(m.id));
  if (fresh) return { next: fresh, left };
  const lastSpoke = (id: string) => {
    for (let i = replies.length - 1; i >= 0; i--) if (replies[i].sender === id) return i;
    return -1;
  };
  const next = [...talkers].filter((m) => m.id !== last?.sender).sort((a, b) => lastSpoke(a.id) - lastSpoke(b.id))[0] ?? talkers[0];
  return { next, left };
}

/** 지금 처리할 일이 있는지 (브라우저가 자동진행할지 판단) */
export async function hasWork(): Promise<boolean> {
  const s = store();
  const [posts, messages, settings] = await Promise.all([s.listPosts(), s.listMessages(200), s.getSettings()]);
  if (messages.some((m) => m.sender === "ceo" && m.state === "pending")) return true;
  if (posts.some((p) => ["drafting", "reviewing", "designing"].includes(p.status) || (p.status === "approved" && !p.publish_error))) return true;
  return !!planChat(messages, settings);
}

async function recoverStale(posts: Post[], messages: Message[]) {
  const s = store();
  const cutoff = Date.now() - STALE_MS;
  for (const p of posts) {
    const back = CLAIMED[p.status];
    if (back && new Date(p.updated_at).getTime() < cutoff) await s.updatePost(p.id, { status: back }, p.status);
  }
  for (const m of messages) {
    if (m.state === "processing" && new Date(m.created_at).getTime() < cutoff) await s.updateMessage(m.id, { state: "pending" }, "processing");
  }
}

/**
 * 한 번 호출에 "AI 한 명의 한 마디"만 진행한다.
 * (서버리스 시간 제한 안에 끝나도록 쪼개고, 브라우저가 idle 이 나올 때까지 반복 호출)
 */
export async function runStep(emit: Emit): Promise<void> {
  const s = store();
  await syncBridges().catch(() => undefined); // 공유 게시판 동기화 (10초에 한 번)
  const [posts, messages, settings] = await Promise.all([s.listPosts(), s.listMessages(200), s.getSettings()]);
  await recoverStale(posts, messages);
  const oldest = (st: PostStatus, extra?: (p: Post) => boolean) =>
    posts.filter((p) => p.status === st && (!extra || extra(p))).sort((a, b) => a.updated_at.localeCompare(b.updated_at))[0];

  const task = messages.find((m) => m.sender === "ceo" && m.state === "pending" && m.kind === "task");
  if (task) return handleTask(task, messages, posts, settings, emit);

  const plan = planChat(messages, settings);
  if (plan) return chatTurn(plan, messages, settings, emit);

  const toPublish = oldest("approved", (p) => !p.publish_error);
  if (toPublish) return doPublish(toPublish, emit);
  const toDesign = oldest("designing");
  if (toDesign) return doDesign(toDesign, settings, emit);
  const toReview = oldest("reviewing");
  if (toReview) return doReview(toReview, settings, emit);
  const toWrite = oldest("drafting");
  if (toWrite) return doWrite(toWrite, settings, emit);

  emit({ type: "idle" });
}

// ───────────── 자유 대화 한 마디 ─────────────
async function chatTurn(plan: ChatPlan, messages: Message[], settings: Settings, emit: Emit) {
  const s = store();
  if (!(await s.claimLock("chat", 120_000))) return emit({ type: "idle" });
  const me = plan.next;
  if (isPainter(me)) {
    try {
      await paintTurn(me, messages, settings, emit);
    } finally {
      await s.releaseLock("chat");
    }
    return;
  }
  try {
    const members = membersOf(settings);
    const msg: Message = { id: newId(), sender: me.id, text: "", kind: "text", role: null, post_id: null, state: null, created_at: now() };
    emit({ type: "typing", sender: me.id });
    let text: string;
    if (isDemo()) {
      await sleep(500);
      emit({ type: "stream_start", message: msg });
      text = await fakeStream(demo.chat(me, messages, members), (t) => emit({ type: "delta", id: msg.id, text: t }));
    } else {
      const model = await resolveModel(me);
      let started = false;
      text = await streamText(
        me,
        {
          system: chatSystem(me, model, members, settings.room_mode ?? "free", settings),
          user: chatUser(messages, members, me, plan.left),
          effort: "low",
          maxTokens: 4000,
        },
        (t) => {
          if (!started) {
            started = true;
            emit({ type: "stream_start", message: msg });
          }
          emit({ type: "delta", id: msg.id, text: t });
        },
      );
    }
    msg.text = cleanReply(text, me) || "(…)";
    msg.created_at = now();
    await s.addMessage(msg);
    emit({ type: "message", message: msg });
  } catch (e) {
    // 실패한 AI는 이번 라운드에서 빠지도록 짧은 실패 메시지를 남긴다
    await say(emit, me.id, `⚠️ 연결 오류로 이번엔 쉴게요. (${errText(e).slice(0, 160)})`);
  } finally {
    await s.releaseLock("chat");
  }
}

// ───────────── 그림 AI ─────────────
async function paintTurn(me: Member, messages: Message[], settings: Settings, emit: Emit) {
  const s = store();
  const members = membersOf(settings);
  const req = [...messages].reverse().find((m) => m.sender === "ceo" && m.kind === "text");
  const request = (req?.text ?? "").replace(/@\S+/g, "").trim() || "브랜드 무드를 보여주는 그림";
  emit({ type: "typing", sender: me.id });
  if (isDemo() || !routeOf("gemini")) {
    await say(emit, me.id, "(데모) Gemini 키를 넣으면 아디쌤 픽셀 스타일로 진짜 그림을 그려 드려요 🎨 설정 → AI 키 넣기에서 Gemini 키를 넣어 주세요.");
    return;
  }
  try {
    const aspect = pickAspect(request);
    const img = await generateImage(imagePrompt(request, messages, members, settings), aspect, me.model || undefined);
    const id = newId();
    await s.addImage({ id, mime: img.mime, data: img.data, prompt: request.slice(0, 500) });
    await say(emit, me.id, img.text || `그렸어요! (${aspect})`, { kind: "image", media: id });
  } catch (e) {
    await say(emit, me.id, `⚠️ 그림을 못 그렸어요: ${errText(e).slice(0, 200)}`);
  }
}

// ───────────── 팀장: 콘텐츠 제작 지시 처리 ─────────────
async function handleTask(msg: Message, history: Message[], posts: Post[], settings: Settings, emit: Emit) {
  const s = store();
  const claimed = await s.updateMessage(msg.id, { state: "processing" }, "pending");
  if (!claimed) return emit({ type: "changed" });
  const pm = memberForRole(settings, "pm");
  const writer = memberForRole(settings, "writer");
  if (!pm || !writer) {
    await s.updateMessage(msg.id, { state: "done" });
    await say(emit, "system", "⚠️ 일을 맡을 AI가 없어요. 👥 멤버에서 AI를 켜거나 API 키를 넣어 주세요.");
    return;
  }
  emit({ type: "typing", sender: pm.id });
  try {
    const members = membersOf(settings);
    const team = teamBlock(members, { ...DEFAULT_ROLES, ...settings.roles });
    const r: PmResult = isDemo()
      ? demo.pm(msg.text, posts, writer.name)
      : await jsonCall<PmResult>(pm, {
          system: pmSystem(settings, pm, team),
          user: pmUser(history.filter((m) => m.id !== msg.id), members, posts, msg.text),
          schema: PM_SCHEMA,
          effort: "low",
        });
    if (isDemo()) await sleep(600);

    for (const np of r.new_posts ?? []) {
      if (["naver", "youtube", "instagram", "threads"].includes(np.platform)) await s.createPost(emptyPost(np.platform, np.title, np.brief));
    }
    for (const rv of r.revisions ?? []) {
      const p = posts.find((x) => x.id === rv.post_id);
      if (p && p.status !== "published") await s.updatePost(p.id, { status: "drafting", revision_note: rv.feedback, publish_error: "" });
    }
    for (const id of r.approvals ?? []) await s.updatePost(id, { status: "approved", publish_error: "" }, "pending_approval");

    await say(emit, pm.id, r.reply || "확인했습니다!", { role: "pm" });
    await s.updateMessage(msg.id, { state: "done" });
    emit({ type: "changed" });
  } catch (e) {
    await s.updateMessage(msg.id, { state: "done" });
    await say(emit, "system", `⚠️ 팀장(${pm.name})이 지시를 처리하지 못했어요: ${errText(e)}`);
  }
}

// ───────────── 작가 ─────────────
async function doWrite(post: Post, settings: Settings, emit: Emit) {
  const s = store();
  const me = memberForRole(settings, "writer");
  if (!me) return emit({ type: "idle" });
  const p = await s.updatePost(post.id, { status: "writing" }, "drafting");
  if (!p) return emit({ type: "changed" });
  const isRevision = !!(p.revision_note && p.content);
  await say(
    emit,
    me.id,
    isRevision ? `${PLATFORM_LABEL[p.platform]} 글 수정 들어갑니다! 반영할게요 🙇` : `${PLATFORM_LABEL[p.platform]}용 "${p.title}" 쓰기 시작할게요 ✍️`,
    { role: "writer" },
  );
  const draftMsg: Message = { id: newId(), sender: me.id, text: "", kind: "draft", role: "writer", post_id: p.id, state: null, created_at: now() };
  emit({ type: "stream_start", message: draftMsg });
  try {
    const onDelta = (t: string) => emit({ type: "delta", id: draftMsg.id, text: t });
    const raw = isDemo()
      ? await fakeStream(demo.draft(p), onDelta)
      : await streamText(me, { system: writerSystem(settings, me), user: writerUser(p), effort: "medium" }, onDelta);
    const d = parseDraft(raw, p.title);
    const tags = p.platform === "threads" ? d.tags.slice(0, 1) : d.tags;
    await s.updatePost(p.id, {
      status: "reviewing",
      title: d.title,
      content: d.body,
      hashtags: tags,
      revision_count: isRevision ? p.revision_count + 1 : p.revision_count,
      revision_note: "",
    });
    draftMsg.text = `📝 [${PLATFORM_LABEL[p.platform]}] ${d.title}\n\n${d.body.slice(0, 400)}${d.body.length > 400 ? "…" : ""}`;
    draftMsg.created_at = now();
    await s.addMessage(draftMsg);
    emit({ type: "message", message: draftMsg });
    const reviewer = memberForRole(settings, "reviewer");
    await say(emit, me.id, `@${reviewer?.name ?? "검수"} 검수 부탁드려요!`, { role: "writer" });
    emit({ type: "changed" });
  } catch (e) {
    await s.updatePost(p.id, { status: "drafting" });
    await say(emit, "system", `⚠️ 작가(${me.name}) 작성 실패(${PLATFORM_LABEL[p.platform]}): ${errText(e)}`);
    throw e;
  }
}

// ───────────── 검수 ─────────────
async function doReview(post: Post, settings: Settings, emit: Emit) {
  const s = store();
  const me = memberForRole(settings, "reviewer");
  const writer = memberForRole(settings, "writer");
  if (!me) return emit({ type: "idle" });
  const p = await s.updatePost(post.id, { status: "checking" }, "reviewing");
  if (!p) return emit({ type: "changed" });
  emit({ type: "typing", sender: me.id });
  try {
    const members = membersOf(settings);
    const team = teamBlock(members, { ...DEFAULT_ROLES, ...settings.roles });
    const r: ReviewResult = isDemo()
      ? demo.review(p, writer?.name ?? "작가")
      : await jsonCall<ReviewResult>(me, {
          system: reviewerSystem(settings, me, team, writer?.name ?? "작가"),
          user: reviewerUser(p),
          schema: REVIEW_SCHEMA,
          effort: "low",
        });
    if (isDemo()) await sleep(700);
    const issues = Array.isArray(r.issues) ? r.issues : [];
    const notes = issues.map((i) => "• " + i).join("\n");
    const passed = !!r.pass || p.revision_count >= MAX_REVISIONS;
    const next: PostStatus = !passed ? "drafting" : p.platform === "instagram" || p.platform === "youtube" ? "designing" : "pending_approval";

    await s.updatePost(p.id, { status: next, review_score: Number(r.score) || 0, review_notes: notes, revision_note: passed ? "" : notes || r.chat });
    let chat = r.chat || (passed ? "통과입니다 ✅" : "수정이 필요해요");
    if (!r.pass && passed) chat += `\n(수정 ${MAX_REVISIONS}회 진행해서 대표님 판단으로 넘길게요)`;
    await say(emit, me.id, `${chat}\n\n점수 ${r.score}점${notes ? "\n" + notes : ""}`, { kind: "review", role: "reviewer", post_id: p.id });
    if (next === "pending_approval") await requestApproval(p.id, emit);
    emit({ type: "changed" });
  } catch (e) {
    await s.updatePost(p.id, { status: "reviewing" });
    await say(emit, "system", `⚠️ 검수(${me.name}) 실패: ${errText(e)}`);
    throw e;
  }
}

// ───────────── 디자이너 ─────────────
async function doDesign(post: Post, settings: Settings, emit: Emit) {
  const s = store();
  const me = memberForRole(settings, "designer");
  if (!me) return emit({ type: "idle" });
  const p = await s.updatePost(post.id, { status: "painting" }, "designing");
  if (!p) return emit({ type: "changed" });
  emit({ type: "typing", sender: me.id });
  try {
    const r: DesignResult = isDemo()
      ? demo.design(p)
      : await jsonCall<DesignResult>(me, { system: designerSystem(settings, me, p), user: designerUser(p), schema: DESIGN_SCHEMA, effort: "low" });
    if (isDemo()) await sleep(700);
    const slides = (Array.isArray(r.slides) ? r.slides : []).filter((x) => x && x.heading).slice(0, 10);
    await s.updatePost(p.id, { status: "pending_approval", slides });
    await say(emit, me.id, r.chat || (p.platform === "youtube" ? `썸네일 ${slides.length}안 만들었어요 🎨` : `카드뉴스 ${slides.length}장 만들었어요 🎨`), { kind: "design", role: "designer", post_id: p.id });
    await requestApproval(p.id, emit);
    emit({ type: "changed" });
  } catch (e) {
    await s.updatePost(p.id, { status: "designing" });
    await say(emit, "system", `⚠️ 디자인(${me.name}) 실패: ${errText(e)}`);
    throw e;
  }
}

async function requestApproval(postId: string, emit: Emit) {
  const p = await store().getPost(postId);
  if (!p) return;
  await say(emit, "system", `👑 대표님 승인 대기: [${PLATFORM_LABEL[p.platform]}] ${p.title}`, { kind: "approval", post_id: p.id });
  await kakaoNotify(`[Adissam's AI Talk] 승인 요청 👑\n[${PLATFORM_LABEL[p.platform]}] ${p.title}\n검수 ${p.review_score ?? "-"}점`);
}

// ───────────── 발행봇 ─────────────
async function doPublish(post: Post, emit: Emit) {
  const s = store();
  const p = await s.updatePost(post.id, { status: "publishing" }, "approved");
  if (!p) return emit({ type: "changed" });
  emit({ type: "typing", sender: "publisher" });
  const r = await publish(p);
  if (r.ok) {
    await s.updatePost(p.id, { status: "published", published_url: r.url || "", publish_error: "" });
    await say(emit, "publisher", `🚀 ${r.message}! [${PLATFORM_LABEL[p.platform]}] ${p.title}${r.url ? "\n" + r.url : ""}`, {
      kind: "published",
      role: "publisher",
      post_id: p.id,
    });
    await kakaoNotify(`[Adissam's AI Talk] 발행 완료 🚀\n[${PLATFORM_LABEL[p.platform]}] ${p.title}`, r.url || undefined);
  } else {
    await s.updatePost(p.id, { status: "approved", publish_error: r.message });
    await say(emit, "publisher", `${r.manual ? "📋" : "⚠️"} [${PLATFORM_LABEL[p.platform]}] ${r.message}`, {
      kind: "published",
      role: "publisher",
      post_id: p.id,
    });
  }
  emit({ type: "changed" });
}

function errText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
