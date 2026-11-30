import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { kakaoRedirectUri } from "@/lib/kakao";

async function handleGET(req: Request) {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return NextResponse.json({ error: "KAKAO_REST_API_KEY 환경변수를 먼저 넣어 주세요" }, { status: 400 });
  const u = new URL("https://kauth.kakao.com/oauth/authorize");
  u.searchParams.set("client_id", key);
  u.searchParams.set("redirect_uri", kakaoRedirectUri(req.url));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "talk_message");
  return NextResponse.redirect(u.toString());
}

export const GET = guard(handleGET);
