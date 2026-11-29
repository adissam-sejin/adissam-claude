import { NextResponse } from "next/server";
import { store } from "@/lib/store";

const KEYS = ["brand_name", "brand_desc", "target", "tone", "banned_words"] as const;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, string> = {};
  for (const k of KEYS) if (typeof body[k] === "string") patch[k] = body[k].slice(0, 2000);
  if (body.kakao_unlink) Object.assign(patch, { kakao_access_token: "", kakao_refresh_token: "", kakao_expires_at: 0 });
  await store().saveSettings(patch);
  return NextResponse.json({ ok: true });
}
