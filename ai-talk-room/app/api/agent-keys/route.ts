import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAgentKey, listAgentKeys, revokeAgentKeys } from "@/lib/agentkeys";
import { AUTH_COOKIE } from "@/lib/auth";
import { guard } from "@/lib/ctx";
import { baseUrl } from "@/lib/kakao";

/** 외부 AI용 MCP 연결 주소 발급/목록/해지 (대표만) */
async function token() {
  return (await cookies()).get(AUTH_COOKIE)?.value ?? "";
}

async function handleGET() {
  return NextResponse.json({ keys: await listAgentKeys(await token()) });
}

async function handlePOST(req: Request) {
  const { member_id } = await req.json().catch(() => ({}));
  if (!member_id) return NextResponse.json({ error: "member_id 필요" }, { status: 400 });
  const key = await createAgentKey(await token(), String(member_id));
  return NextResponse.json({ url: `${baseUrl(req.url)}/api/mcp?key=${key}`, key });
}

async function handleDELETE(req: Request) {
  const { member_id } = await req.json().catch(() => ({}));
  if (!member_id) return NextResponse.json({ error: "member_id 필요" }, { status: 400 });
  await revokeAgentKeys(await token(), String(member_id));
  return NextResponse.json({ ok: true });
}

export const GET = guard(handleGET);
export const POST = guard(handlePOST);
export const DELETE = guard(handleDELETE);
