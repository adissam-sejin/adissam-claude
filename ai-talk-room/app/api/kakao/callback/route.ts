import { NextResponse } from "next/server";
import { baseUrl, kakaoExchangeCode } from "@/lib/kakao";
import { begin } from "@/lib/ctx";

export async function GET(req: Request) {
  // 콜백도 로그인한 대표만 연결할 수 있게 확인
  try {
    await begin();
  } catch {
    return NextResponse.redirect(baseUrl(req.url) + "/login");
  }
  const code = new URL(req.url).searchParams.get("code");
  if (!code) return NextResponse.redirect(baseUrl(req.url) + "/?kakao=fail");
  try {
    await kakaoExchangeCode(code, req.url);
    return NextResponse.redirect(baseUrl(req.url) + "/?kakao=ok");
  } catch {
    return NextResponse.redirect(baseUrl(req.url) + "/?kakao=fail");
  }
}
