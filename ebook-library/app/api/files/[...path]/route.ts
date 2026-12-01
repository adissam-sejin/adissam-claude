import { promises as fs } from "fs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import path from "path";
import { AUTH_COOKIE } from "@/lib/auth";
import { FILES_DIR, store } from "@/lib/store";
import { PATH_RE } from "@/lib/types";

/** 파일 저장 모드(시험용)에서만 쓰는 그림 보관함. Supabase 를 연결하면 Storage 가 대신합니다. */
const TYPES: Record<string, string> = { ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png" };

async function target(params: Promise<{ path: string[] }>) {
  const rel = (await params).path.join("/");
  if (store().kind !== "file" || !PATH_RE.test(rel)) return null;
  return { rel, abs: path.join(FILES_DIR, rel) };
}

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const t = await target(ctx.params);
  if (!t) return new NextResponse("not found", { status: 404 });
  try {
    const buf = await fs.readFile(t.abs);
    return new NextResponse(new Uint8Array(buf), {
      headers: { "content-type": TYPES[path.extname(t.abs)] || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new NextResponse("not found", { status: 404 });
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const t = await target(ctx.params);
  if (!t || !TYPES[path.extname(t.abs)]) return new NextResponse("not found", { status: 404 });
  const token = (await cookies()).get(AUTH_COOKIE)?.value || "";
  if ((await store().login(token)) !== "ok") return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > 15 * 1024 * 1024) return NextResponse.json({ error: "파일이 너무 커요" }, { status: 413 });
  await fs.mkdir(path.dirname(t.abs), { recursive: true });
  await fs.writeFile(t.abs, buf);
  return NextResponse.json({ ok: true });
}
