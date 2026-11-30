import { guard } from "@/lib/ctx";
import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { PROVIDERS } from "@/lib/providers";
import { Member, ProviderId, Role, RoomMode } from "@/lib/types";

const MODES: RoomMode[] = ["free", "debate", "brainstorm", "work"];

/** 멤버(초대된 AI)·역할·대화 설정 저장 */
async function handlePOST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if (Array.isArray(body.members)) {
    const seen = new Set<string>();
    const members: Member[] = [];
    for (const raw of body.members.slice(0, 20)) {
      const provider = raw?.provider as ProviderId;
      if (!PROVIDERS[provider]) continue;
      const id = String(raw.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || `ai${Date.now()}`;
      if (seen.has(id) || id === "ceo" || id === "system" || id === "publisher") continue;
      seen.add(id);
      members.push({
        id,
        name: String(raw.name || PROVIDERS[provider].label).replace(/[@\[\]]/g, "").slice(0, 20).trim() || PROVIDERS[provider].label,
        provider,
        model: String(raw.model || "").slice(0, 100).trim(),
        persona: String(raw.persona || "").slice(0, 600),
        tag: String(raw.tag || "").slice(0, 8).trim() || undefined,
        kind: raw.kind === "image" ? "image" : undefined,
        active: raw.active !== false,
      });
    }
    patch.members = members;
  }
  if (body.roles && typeof body.roles === "object") {
    const roles: Partial<Record<Role, string>> = {};
    for (const r of ["pm", "writer", "reviewer", "designer"] as Role[]) if (typeof body.roles[r] === "string") roles[r] = body.roles[r];
    patch.roles = roles;
  }
  if (body.max_turns !== undefined) patch.max_turns = Math.max(1, Math.min(30, Number(body.max_turns) || 6));
  if (MODES.includes(body.room_mode)) patch.room_mode = body.room_mode;
  await store().saveSettings(patch);
  return NextResponse.json({ ok: true });
}

export const POST = guard(handlePOST);
