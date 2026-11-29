import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { integrationStatus } from "@/lib/publish";
import { isDemo, MODEL } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = store();
  const [posts, messages, settings] = await Promise.all([s.listPosts(), s.listMessages(300), s.getSettings()]);
  const { kakao_access_token, kakao_refresh_token, kakao_expires_at, ...publicSettings } = settings;
  void kakao_access_token;
  void kakao_expires_at;
  return NextResponse.json({
    posts,
    messages,
    settings: publicSettings,
    integrations: { ...integrationStatus(), kakao_linked: !!kakao_refresh_token },
    storage: s.kind,
    ephemeral: s.kind === "file" && !!process.env.VERCEL,
    demo: isDemo(),
    model: MODEL,
  });
}
