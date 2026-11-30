import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { newId, now, store } from "@/lib/store";
import { PLATFORM_LABEL, Post } from "@/lib/types";

async function handlePOST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const s = store();
  const post = await s.getPost(id);
  if (!post) return NextResponse.json({ error: "글을 찾을 수 없어요" }, { status: 404 });
  const label = `[${PLATFORM_LABEL[post.platform]}] ${post.title}`;
  const ceoSay = (text: string) =>
    s.addMessage({ id: newId(), sender: "ceo", text, kind: "task", post_id: post.id, state: "done", created_at: now() });
  const sysSay = (text: string) =>
    s.addMessage({ id: newId(), sender: "system", text, kind: "text", post_id: post.id, state: null, created_at: now() });

  let updated: Post | null = post;
  switch (body.action) {
    case "approve":
      updated = await s.updatePost(id, { status: "approved", publish_error: "" }, "pending_approval");
      if (updated) await ceoSay(`✅ 승인합니다. ${label}\n@발행봇 올려주세요`);
      break;
    case "reject": {
      const fb = String(body.feedback || "").trim() || "전체적으로 다시 다듬어 주세요.";
      updated = await s.updatePost(id, { status: "drafting", revision_note: fb, publish_error: "", revision_count: 0 });
      await ceoSay(`↩️ 반려합니다. ${label}\n@김작가 ${fb}`);
      break;
    }
    case "retry_publish":
      updated = await s.updatePost(id, { status: "approved", publish_error: "" }, ["approved"]);
      break;
    case "mark_published":
      updated = await s.updatePost(id, { status: "published", published_url: String(body.url || ""), publish_error: "" });
      await sysSay(`🚀 대표님이 직접 발행 완료 처리: ${label}${body.url ? "\n" + body.url : ""}`);
      break;
    case "edit": {
      const patch: Partial<Post> = {};
      if (typeof body.title === "string") patch.title = body.title;
      if (typeof body.content === "string") patch.content = body.content;
      if (Array.isArray(body.hashtags)) patch.hashtags = body.hashtags.map(String);
      updated = await s.updatePost(id, patch);
      break;
    }
    case "delete":
      await s.deletePost(id);
      return NextResponse.json({ ok: true });
    default:
      return NextResponse.json({ error: "알 수 없는 동작" }, { status: 400 });
  }
  if (!updated) return NextResponse.json({ error: "상태가 바뀌어서 처리하지 못했어요. 새로고침해 주세요." }, { status: 409 });
  return NextResponse.json({ post: updated });
}

export const POST = guard(handlePOST);
