import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, passwordToken } from "./lib/auth";

// APP_PASSWORD 가 설정돼 있으면 로그인한 사람만 접근 (API 키 비용 보호)
export async function middleware(req: NextRequest) {
  const pw = process.env.APP_PASSWORD;
  if (!pw) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (
    pathname === "/login" ||
    pathname === "/api/login" ||
    pathname.startsWith("/api/card/") || // 인스타가 가져갈 카드 이미지는 공개
    pathname === "/api/kakao/callback"
  )
    return NextResponse.next();
  const ok = req.cookies.get(AUTH_COOKIE)?.value === (await passwordToken(pw));
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
