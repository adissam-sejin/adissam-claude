import {
  AGENTS,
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
  writerSystem,
  writerUser,
} from "./agents";
import { kakaoNotify } from "./kakao";
import { isDemo, jsonCall, streamText } from "./llm";
import { publish } from "./publish";
import { newId, now, store } from "./store";
import { Message, Platform, PLATFORM_LABEL, Post, PostStatus, Sender } from "./types";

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

async function say(emit: Emit, sender: Sender, text: string, extra: Partial<Message> = {}) {
  const m: Message = { id: newId(), sender, text, kind: "text", post_id: null, state: null, created_at: now(), ...extra };
  await store().addMessage(m);
  emit({ type: "message", message: m });
  return m;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 데모 모드에서 타이핑하는 것처럼 보여주기 */
async function fakeStream(text: string, onDelta: (t: string) => void) {
  for (let i = 0; i < text.length; i += 6) {
    onDelta(text.slice(i, i + 6));
    await sleep(15);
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

/** 중간에 서버가 죽어서 "작업중"에 멈춘 항목을 되돌린다 */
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
 * 한 번 호출에 "에이전트 한 명의 한 턴"만 진행한다.
 * (서버리스 함수 시간 제한 안에 끝나도록 쪼개고, 브라우저가 idle 이 나올 때까지 반복 호출)
 */
export async function runStep(emit: Emit): Promise<void> {
  const s = store();
  const [posts, messages] = await Promise.all([s.listPosts(), s.listMessages(200)]);
  await recoverStale(posts, messages);
  const oldest = (st: PostStatus, extra?: (p: Post) => boolean) =>
    posts.filter((p) => p.status === st && (!extra || extra(p))).sort((a, b) => a.updated_at.localeCompare(b.updated_at))[0];

  const pending = messages.find((m) => m.sender === "ceo" && m.state === "pending");
  if (pending) return handleCeo(pending, messages, posts, emit);

  const toPublish = oldest("approved", (p) => !p.publish_error);
  if (toPublish) return doPublish(toPublish, emit);

  const toDesign = oldest("designing");
  if (toDesign) return doDesign(toDesign, emit);

  const toReview = oldest("reviewing");
  if (toReview) return doReview(toReview, emit);

  const toWrite = oldest("drafting");
  if (toWrite) return doWrite(toWrite, emit);

  emit({ type: "idle" });
}

// ───────────── 오팀장 ─────────────
async function handleCeo(msg: Message, history: Message[], posts: Post[], emit: Emit) {
  const s = store();
  const claimed = await s.updateMessage(msg.id, { state: "processing" }, "pending");
  if (!claimed) return emit({ type: "changed" });
  emit({ type: "typing", sender: "pm" });
  try {
    const settings = await s.getSettings();
    const r: PmResult = isDemo()
      ? demo.pm(msg.text, posts)
      : await jsonCall<PmResult>({
          system: pmSystem(settings),
          user: pmUser(history.filter((m) => m.id !== msg.id), posts, msg.text),
          schema: PM_SCHEMA,
          effort: "low",
        });
    if (isDemo()) await sleep(600);

    for (const np of r.new_posts) await s.createPost(emptyPost(np.platform, np.title, np.brief));
    for (const rv of r.revisions) {
      const p = posts.find((x) => x.id === rv.post_id);
      if (p && p.status !== "published")
        await s.updatePost(p.id, { status: "drafting", revision_note: rv.feedback, publish_error: "" });
    }
    for (const id of r.approvals) await s.updatePost(id, { status: "approved", publish_error: "" }, "pending_approval");

    await say(emit, "pm", r.reply);
    await s.updateMessage(msg.id, { state: "done" });
    emit({ type: "changed" });
  } catch (e) {
    await s.updateMessage(msg.id, { state: "done" });
    await say(emit, "system", "⚠️ 오팀장이 메시지를 처리하지 못했어요: " + errText(e));
  }
}

// ───────────── 김작가 ─────────────
async function doWrite(post: Post, emit: Emit) {
  const s = store();
  const p = await s.updatePost(post.id, { status: "writing" }, "drafting");
  if (!p) return emit({ type: "changed" });
  const isRevision = !!(p.revision_note && p.content);
  await say(
    emit,
    "writer",
    isRevision
      ? `${PLATFORM_LABEL[p.platform]} 글 수정 들어갑니다! 반영할게요 🙇`
      : `${PLATFORM_LABEL[p.platform]}용 "${p.title}" 쓰기 시작할게요 ✍️`,
  );
  const draftMsg: Message = { id: newId(), sender: "writer", text: "", kind: "draft", post_id: p.id, state: null, created_at: now() };
  emit({ type: "stream_start", message: draftMsg });
  try {
    const settings = await s.getSettings();
    const onDelta = (t: string) => emit({ type: "delta", id: draftMsg.id, text: t });
    const raw = isDemo()
      ? await fakeStream(demo.draft(p), onDelta)
      : await streamText({ system: writerSystem(settings), user: writerUser(p), effort: "medium" }, onDelta);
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
    await s.addMessage(draftMsg);
    emit({ type: "message", message: draftMsg });
    await say(emit, "writer", "@이검수 검수 부탁드려요!");
    emit({ type: "changed" });
  } catch (e) {
    await s.updatePost(p.id, { status: "drafting" });
    await say(emit, "system", `⚠️ 김작가 작성 실패(${PLATFORM_LABEL[p.platform]}): ${errText(e)}`);
    throw e;
  }
}

// ───────────── 이검수 ─────────────
async function doReview(post: Post, emit: Emit) {
  const s = store();
  const p = await s.updatePost(post.id, { status: "checking" }, "reviewing");
  if (!p) return emit({ type: "changed" });
  emit({ type: "typing", sender: "reviewer" });
  try {
    const settings = await s.getSettings();
    const r: ReviewResult = isDemo()
      ? demo.review(p)
      : await jsonCall<ReviewResult>({ system: reviewerSystem(settings), user: reviewerUser(p), schema: REVIEW_SCHEMA, effort: "low" });
    if (isDemo()) await sleep(700);
    const notes = r.issues.map((i) => "• " + i).join("\n");
    const passed = r.pass || p.revision_count >= MAX_REVISIONS;

    let next: PostStatus;
    if (!passed) next = "drafting";
    else if (p.platform === "instagram") next = "designing";
    else next = "pending_approval";

    await s.updatePost(p.id, {
      status: next,
      review_score: r.score,
      review_notes: notes,
      revision_note: passed ? "" : notes || r.chat,
    });
    let chat = r.chat;
    if (!r.pass && passed) chat += `\n(수정 ${MAX_REVISIONS}회 진행해서 대표님 판단으로 넘길게요)`;
    await say(emit, "reviewer", `${chat}\n\n점수 ${r.score}점${notes ? "\n" + notes : ""}`, { kind: "review", post_id: p.id });
    if (next === "pending_approval") await requestApproval(p.id, emit);
    emit({ type: "changed" });
  } catch (e) {
    await s.updatePost(p.id, { status: "reviewing" });
    await say(emit, "system", "⚠️ 검수 실패: " + errText(e));
    throw e;
  }
}

// ───────────── 박디자 ─────────────
async function doDesign(post: Post, emit: Emit) {
  const s = store();
  const p = await s.updatePost(post.id, { status: "painting" }, "designing");
  if (!p) return emit({ type: "changed" });
  emit({ type: "typing", sender: "designer" });
  try {
    const settings = await s.getSettings();
    const r: DesignResult = isDemo()
      ? demo.design(p)
      : await jsonCall<DesignResult>({ system: designerSystem(settings), user: designerUser(p), schema: DESIGN_SCHEMA, effort: "low" });
    if (isDemo()) await sleep(700);
    await s.updatePost(p.id, { status: "pending_approval", slides: r.slides.slice(0, 10) });
    await say(emit, "designer", r.chat, { kind: "design", post_id: p.id });
    await requestApproval(p.id, emit);
    emit({ type: "changed" });
  } catch (e) {
    await s.updatePost(p.id, { status: "designing" });
    await say(emit, "system", "⚠️ 디자인 실패: " + errText(e));
    throw e;
  }
}

async function requestApproval(postId: string, emit: Emit) {
  const p = await store().getPost(postId);
  if (!p) return;
  await say(emit, "system", `👑 대표님 승인 대기: [${PLATFORM_LABEL[p.platform]}] ${p.title}`, { kind: "approval", post_id: p.id });
  await kakaoNotify(`[AI 카톡방] 승인 요청 👑\n[${PLATFORM_LABEL[p.platform]}] ${p.title}\n검수 ${p.review_score ?? "-"}점`);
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
      post_id: p.id,
    });
    await kakaoNotify(`[AI 카톡방] 발행 완료 🚀\n[${PLATFORM_LABEL[p.platform]}] ${p.title}`, r.url || undefined);
  } else {
    await s.updatePost(p.id, { status: "approved", publish_error: r.message });
    await say(emit, "publisher", `${r.manual ? "📋" : "⚠️"} [${PLATFORM_LABEL[p.platform]}] ${r.message}`, { kind: "published", post_id: p.id });
  }
  emit({ type: "changed" });
}

function errText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export { AGENTS };
