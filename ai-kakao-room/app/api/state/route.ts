import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { integrationStatus } from "@/lib/publish";
import { availability, isDemo, CLAUDE_DEFAULT } from "@/lib/llm";
import { hasWork } from "@/lib/engine";
import { DEFAULT_ROLES, membersOf } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = store();
  const [posts, messages, settings, work] = await Promise.all([s.listPosts(), s.listMessages(300), s.getSettings(), hasWork()]);
  const { kakao_access_token, kakao_refresh_token, kakao_expires_at, ...publicSettings } = settings;
  void kakao_access_token;
  void kakao_expires_at;
  return NextResponse.json({
    posts,
    messages,
    settings: {
      ...publicSettings,
      members: membersOf(settings),
      roles: { ...DEFAULT_ROLES, ...settings.roles },
      max_turns: settings.max_turns ?? 6,
      room_mode: settings.room_mode ?? "free",
    },
    providers: availability(),
    integrations: { ...integrationStatus(), kakao_linked: !!kakao_refresh_token },
    storage: s.kind,
    ephemeral: s.kind === "file" && !!process.env.VERCEL,
    demo: isDemo(),
    claude_default: CLAUDE_DEFAULT,
    work,
  });
}
