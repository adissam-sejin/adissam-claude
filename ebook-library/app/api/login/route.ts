import { NextResponse } from "next/server";
import { AUTH_COOKIE, passwordToken } from "@/lib/auth";
import { store } from "@/lib/store";

/** 관리자 로그인. setup: true 면 비밀번호를 처음 만듭니다(아직 없을 때만). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pw = String(body.password || "");
  if (body.setup && pw.length < 6) return NextResponse.json({ error: "비밀번호는 6글자 이상으로 정해 주세요" }, { status: 400 });
  const token = await passwordToken(pw);
  const s = store();
  if (body.setup) {
    if (!(await s.setup(token))) return NextResponse.json({ error: "이미 비밀번호가 만들어져 있어요" }, { status: 409 });
  } else {
    const r = await s.login(token);
    if (r === "locked") return NextResponse.json({ error: "여러 번 틀려서 잠겼어요. 5분 뒤에 다시 해 주세요" }, { status: 429 });
    if (r === "setup") return NextResponse.json({ error: "setup" }, { status: 409 });
    if (r !== "ok") return NextResponse.json({ error: "비밀번호가 달라요" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 60,
    path: "/",
  });
  return res;
}
