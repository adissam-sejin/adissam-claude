import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, passwordToken } from "@/lib/auth";
import { isUuid, store, UnauthorizedError } from "@/lib/store";
import { PATH_RE } from "@/lib/types";

const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);
const paths = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string" && PATH_RE.test(p)) : []);

/** 화면에서 온 값 중 허용된 것만 골라 DB로 넘깁니다 */
function clean(action: string, p: Record<string, unknown>): Record<string, unknown> | null {
  switch (action) {
    case "admin_state":
      return {};
    case "save_library": {
      if (!isUuid(p.id)) return null;
      const out: Record<string, unknown> = { id: p.id };
      if ("name" in p) out.name = str(p.name, 60).trim() || "새 책장";
      if ("description" in p) out.description = str(p.description, 300);
      if ("hidden" in p) out.hidden = !!p.hidden;
      return out;
    }
    case "delete_library":
    case "delete_book":
      return isUuid(p.id) ? { id: p.id } : null;
    case "save_book": {
      if (!isUuid(p.id)) return null;
      const out: Record<string, unknown> = { id: p.id };
      if ("library_id" in p) out.library_id = isUuid(p.library_id) ? p.library_id : null;
      if ("title" in p) out.title = str(p.title, 120).trim() || "제목 없는 책";
      if ("author" in p) out.author = str(p.author, 80);
      if ("description" in p) out.description = str(p.description, 1000);
      if ("hidden" in p) out.hidden = !!p.hidden;
      if ("preview_pages" in p) out.preview_pages = Math.min(500, Math.max(0, Math.round(Number(p.preview_pages)) || 0));
      if ("link_url" in p) out.link_url = /^https?:\/\/[^\s]+$/i.test(String(p.link_url).trim()) ? String(p.link_url).trim().slice(0, 500) : "";
      if ("cover" in p) out.cover = PATH_RE.test(String(p.cover)) ? p.cover : "";
      if ("pages" in p) {
        out.pages = paths(p.pages);
        out.thumbs = paths(p.thumbs);
        out.page_w = Math.round(Number(p.page_w)) || 0;
        out.page_h = Math.round(Number(p.page_h)) || 0;
      }
      return out;
    }
    case "reorder":
      return { kind: p.kind === "libraries" ? "libraries" : "books", ids: Array.isArray(p.ids) ? p.ids.filter(isUuid) : [] };
    case "save_settings":
      return { site_name: str(p.site_name, 40).trim(), tagline: str(p.tagline, 120) };
    case "tickets":
      return { paths: paths(p.paths) };
    default:
      return null;
  }
}

export async function POST(req: Request) {
  const token = (await cookies()).get(AUTH_COOKIE)?.value || "";
  if (!token) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const raw = (body.payload ?? {}) as Record<string, unknown>;
  const s = store();
  try {
    if (action === "set_password") {
      const pw = String(raw.password || "");
      if (pw.length < 6) return NextResponse.json({ error: "비밀번호는 6글자 이상으로 정해 주세요" }, { status: 400 });
      const next = await passwordToken(pw);
      await s.admin(token, "set_password", { token: next });
      const res = NextResponse.json({ ok: true });
      res.cookies.set(AUTH_COOKIE, next, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 60, path: "/" });
      return res;
    }
    const payload = clean(action, raw);
    if (!payload) return NextResponse.json({ error: "잘못된 요청이에요" }, { status: 400 });
    const out = await s.admin(token, action, payload);
    if (action === "tickets") return NextResponse.json({ target: s.uploadTarget() });
    // 책을 지우거나 파일을 바꿨으면, 안 쓰게 된 그림도 지웁니다
    if (Array.isArray(out.removed) && out.removed.length) await s.removeFiles(token, out.removed as string[]).catch(() => {});
    if (action === "admin_state") return NextResponse.json({ ...out, kind: s.kind, files_base: s.filesBase, temporary: s.kind === "file" && !!process.env.VERCEL });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      const res = NextResponse.json({ error: e.reason === "locked" ? "여러 번 틀려서 잠겼어요. 5분 뒤에 다시 해 주세요" : "로그인이 필요해요" }, { status: 401 });
      res.cookies.delete(AUTH_COOKIE);
      return res;
    }
    console.error("[ebook] admin", action, e);
    return NextResponse.json({ error: "저장하지 못했어요. 잠시 뒤에 다시 해 주세요" }, { status: 500 });
  }
}
