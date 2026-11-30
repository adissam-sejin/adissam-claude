import { NextResponse } from "next/server";
import { guard } from "@/lib/ctx";
import { EDITABLE_KEYS } from "@/lib/keys";
import { store } from "@/lib/store";

/** 앱 화면에서 API 키 저장/삭제 (값은 다시 내려보내지 않음) */
async function handlePOST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const s = store();
  const cur = (await s.getSettings()).api_keys ?? {};
  const next = { ...cur };
  for (const k of EDITABLE_KEYS) {
    if (typeof body[k] !== "string") continue;
    const v = body[k].trim();
    if (v) next[k] = v.slice(0, 500);
    else delete next[k];
  }
  await s.saveSettings({ api_keys: next });
  return NextResponse.json({ ok: true });
}

export const POST = guard(handlePOST);
