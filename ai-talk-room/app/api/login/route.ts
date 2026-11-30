import { NextResponse } from "next/server";
import { AUTH_COOKIE, passwordToken } from "@/lib/auth";
import { store } from "@/lib/store";

export async function POST(req: Request) {
  const { password } = await req.json().catch(() => ({ password: "" }));
  const pw = String(password || "");
  const token = await passwordToken(pw);
  const envPw = process.env.APP_PASSWORD;
  let ok = false;
  if (envPw) ok = pw === envPw;
  else {
    // 비밀번호는 DB에 (해시로) 저장돼 있음
    const s = store();
    ok = s.checkToken ? await s.checkToken(token) : false;
  }
  if (!ok) return NextResponse.json({ error: "비밀번호가 달라요" }, { status: 401 });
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
