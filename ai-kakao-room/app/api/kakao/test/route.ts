import { NextResponse } from "next/server";
import { kakaoNotify } from "@/lib/kakao";

export async function POST(req: Request) {
  const r = await kakaoNotify("[AI 카톡방] 알림 테스트입니다 🔔 앞으로 승인 요청이 오면 여기로 알려드릴게요!", new URL(req.url).origin);
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
