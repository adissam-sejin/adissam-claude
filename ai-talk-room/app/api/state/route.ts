import { guard } from "@/lib/ctx";
import { EDITABLE_KEYS, setRuntimeKeys } from "@/lib/keys";
import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { integrationStatus } from "@/lib/publish";
import { availability, isDemo, CLAUDE_DEFAULT } from "@/lib/llm";
import { hasWork } from "@/lib/engine";
import { DEFAULT_ROLES, membersOf } from "@/lib/providers";
import { driveConfigured, githubConfigured, githubIssueUrl, syncBridges } from "@/lib/bridge";

export const dynamic = "force-dynamic";

async function handleGET() {
  const s = store();
  await syncBridges().catch(() => undefined);
  setRuntimeKeys((await s.getSettings()).api_keys);
  const [posts, messages, settings, work] = await Promise.all([s.listPosts(), s.listMessages(300), s.getSettings(), hasWork()]);
  const { kakao_access_token, kakao_refresh_token, kakao_expires_at, api_keys, ...publicSettings } = settings;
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
    keys_set: Object.fromEntries(EDITABLE_KEYS.map((k) => [k, !!process.env[k] || !!api_keys?.[k]])),
    keys_from_env: Object.fromEntries(EDITABLE_KEYS.map((k) => [k, !!process.env[k]])),
    bridge: {
      github: githubConfigured(),
      drive: driveConfigured(),
      issue_url: githubIssueUrl(settings.bridge),
      last_sync: settings.bridge?.last_sync ?? null,
      last_error: settings.bridge?.last_error ?? "",
    },
  });
}

export const GET = guard(handleGET);
