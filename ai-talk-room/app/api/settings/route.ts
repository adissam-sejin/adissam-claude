import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { store } from "@/lib/store";

const KEYS = ["brand_name", "brand_desc", "target", "tone", "banned_words", "brand_style"] as const;

async function handlePOST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, string> = {};
  for (const k of KEYS) if (typeof body[k] === "string") patch[k] = body[k].slice(0, 4000);
  if (body.kakao_unlink) Object.assign(patch, { kakao_access_token: "", kakao_refresh_token: "", kakao_expires_at: 0 });
  await store().saveSettings(patch);
  return NextResponse.json({ ok: true });
}

export const POST = guard(handlePOST);
