import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, passwordToken } from "./lib/auth";

// APP_PASSWORD 가 설정돼 있으면 로그인한 사람만 접근 (API 키 비용 보호)
export async function middleware(req: NextRequest) {
  const pw = process.env.APP_PASSWORD;
  if (!pw && process.env.AKR_FILE_STORE === "1") return NextResponse.next(); // 로컬 시험용
  const { pathname } = req.nextUrl;
  if (
    pathname === "/login" ||
    pathname === "/api/login" ||
    pathname.startsWith("/api/card/") || // 인스타가 가져갈 카드 이미지는 공개
    pathname.startsWith("/api/image/") || // 그림 AI 이미지도 공개(추측 불가능한 id)
    pathname === "/api/mcp" || // 외부 AI(MCP)는 연결 키로 따로 확인
    pathname === "/api/kakao/callback"
  )
    return NextResponse.next();
  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  // 환경변수 비밀번호면 여기서 확인, DB 비밀번호면 쿠키 유무만 보고 실제 확인은 DB 함수가 한다
  const ok = pw ? cookie === (await passwordToken(pw)) : !!cookie;
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = {
  // 공유 미리보기(OG)·앱 아이콘·로고는 로그인 없이
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|apple-touch-icon.png|og.png|manifest.webmanifest|logos/).*)"],
};
