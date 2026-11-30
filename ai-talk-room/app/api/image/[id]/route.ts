import { store } from "@/lib/store";

export const runtime = "nodejs";

/** 그림 AI가 만든 이미지 (추측 불가능한 id로 공개 — 인스타 발행·공유용) */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("not found", { status: 404 });
  const img = await store().getImage(id);
  if (!img) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(img.data, "base64")), {
    headers: { "Content-Type": img.mime, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
