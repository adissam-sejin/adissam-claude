import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";

/**
 * 외부 AI(MCP) 연결 키.
 * - 키 = "akr_" + 랜덤. DB에는 키의 해시와, 키로만 풀 수 있게 암호화한 "입장 토큰"만 저장한다.
 * - 외부 AI가 키로 접속하면: 해시로 암호문을 찾고 → 키로 풀어 입장 토큰을 얻고 → 그 토큰으로 DB(akr_api)를 쓴다.
 * 그래서 서버에도 DB에도 비밀값이 평문으로 남지 않는다.
 */
const db = () => createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const wrapKey = (key: string) => crypto.createHash("sha256").update("akr-wrap:" + key).digest();

function wrap(token: string, key: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", wrapKey(key), iv);
  const enc = Buffer.concat([c.update(token, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

function unwrap(wrapped: string, key: string) {
  const [iv, tag, enc] = wrapped.split(".").map((x) => Buffer.from(x, "base64url"));
  const d = crypto.createDecipheriv("aes-256-gcm", wrapKey(key), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

/** 대표 토큰으로 새 연결 키 발급 (키는 이때 한 번만 보여준다) */
export async function createAgentKey(ownerToken: string, memberId: string) {
  const key = "akr_" + crypto.randomBytes(24).toString("base64url");
  const { error } = await db().rpc("akr_agent_admin", {
    p_token: ownerToken,
    p_op: "add",
    p_args: { key_hash: sha256(key), member_id: memberId, wrapped: wrap(ownerToken, key) },
  });
  if (error) throw new Error(error.message);
  return key;
}

export async function revokeAgentKeys(ownerToken: string, memberId: string) {
  const { error } = await db().rpc("akr_agent_admin", { p_token: ownerToken, p_op: "remove_member", p_args: { member_id: memberId } });
  if (error) throw new Error(error.message);
}

export async function listAgentKeys(ownerToken: string): Promise<{ member_id: string; created_at: string }[]> {
  const { data, error } = await db().rpc("akr_agent_admin", { p_token: ownerToken, p_op: "list", p_args: {} });
  if (error) throw new Error(error.message);
  return (data as { member_id: string; created_at: string }[]) ?? [];
}

/** 연결 키 → (멤버 id, 입장 토큰). 틀린 키면 null */
export async function resolveAgentKey(key: string): Promise<{ memberId: string; token: string } | null> {
  if (!/^akr_[A-Za-z0-9_-]{20,}$/.test(key)) return null;
  const { data, error } = await db().rpc("akr_agent_unwrap", { p_key_hash: sha256(key) });
  if (error || !data) return null;
  const r = data as { member_id: string; wrapped: string };
  try {
    return { memberId: r.member_id, token: unwrap(r.wrapped, key) };
  } catch {
    return null;
  }
}
