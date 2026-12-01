import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { cache } from "react";
import { BUCKET, FORCE_FILE_STORE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";
import { BookDetail, BookSummary, DEFAULT_SETTINGS, Library, PATH_RE, SiteSettings, SiteState, UploadTarget } from "./types";

/**
 * 저장소: Supabase 설정이 있으면 Supabase(DB 함수 ebk_api + Storage),
 * 없으면 서버의 파일(.data/, Vercel 에서는 /tmp — 재시작하면 사라짐).
 */
export interface Store {
  kind: "supabase" | "file";
  /** 페이지 그림 주소 앞부분 */
  filesBase: string;
  state(): Promise<SiteState>;
  book(id: string): Promise<{ book: BookDetail; library: { id: string; name: string } | null } | null>;
  /** 관리자 비밀번호 처음 만들기 (이미 있으면 false) */
  setup(token: string): Promise<boolean>;
  login(token: string): Promise<"ok" | "bad" | "locked" | "setup">;
  /** 관리자 작업. 토큰이 틀리면 UnauthorizedError */
  admin(token: string, action: string, payload: Record<string, unknown>): Promise<Record<string, unknown>>;
  uploadTarget(): UploadTarget;
  /** 더 이상 쓰지 않는 그림 지우기 */
  removeFiles(token: string, paths: string[]): Promise<void>;
}

export class UnauthorizedError extends Error {
  constructor(public reason = "unauthorized") {
    super(reason);
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

function withDefaults(s: Partial<SiteSettings> | null | undefined): SiteSettings {
  return {
    site_name: s?.site_name?.trim() || DEFAULT_SETTINGS.site_name,
    tagline: s?.tagline ?? DEFAULT_SETTINGS.tagline,
  };
}

// ───────────────────────── Supabase (공개 키 + DB 함수) ─────────────────────────
class RpcStore implements Store {
  kind = "supabase" as const;
  filesBase = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
  constructor(private db: SupabaseClient) {}

  private async call(action: string, token = "", payload: Record<string, unknown> = {}) {
    const { data, error } = await this.db.rpc("ebk_api", { p_action: action, p_token: token, p_payload: payload });
    if (error) throw new Error("Supabase 오류: " + error.message);
    return (data ?? {}) as Record<string, unknown>;
  }
  async state() {
    const r = await this.call("state");
    return {
      settings: withDefaults(r.settings as Partial<SiteSettings>),
      libraries: (r.libraries as Library[]) ?? [],
      books: (r.books as BookSummary[]) ?? [],
      has_password: !!r.has_password,
    };
  }
  async book(id: string) {
    const r = await this.call("book", "", { id });
    if (!r.book) return null;
    return { book: r.book as BookDetail, library: (r.library as { id: string; name: string }) ?? null };
  }
  async setup(token: string) {
    const r = await this.call("setup", token);
    return !!r.ok;
  }
  async login(token: string) {
    const r = await this.call("login", token);
    if (r.ok) return "ok" as const;
    return r.error === "locked" ? ("locked" as const) : r.error === "setup" ? ("setup" as const) : ("bad" as const);
  }
  async admin(token: string, action: string, payload: Record<string, unknown>) {
    const r = await this.call(action, token, payload);
    if (r.error === "unauthorized" || r.error === "locked" || r.error === "setup") throw new UnauthorizedError(String(r.error));
    if (r.error) throw new Error(String(r.error));
    if (r.settings) r.settings = withDefaults(r.settings as Partial<SiteSettings>);
    return r;
  }
  uploadTarget(): UploadTarget {
    return { mode: "supabase", url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY, bucket: BUCKET };
  }
  async removeFiles(token: string, paths: string[]) {
    const list = paths.filter((p) => PATH_RE.test(p));
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      // 지우는 것도 "허가표"가 있는 경로만 가능 (supabase/schema.sql 의 정책)
      await this.admin(token, "tickets", { paths: chunk });
      const { error } = await this.db.storage.from(BUCKET).remove(chunk);
      if (error) console.warn("[ebook] 파일 삭제 실패:", error.message);
    }
  }
}

// ───────────────────────── 파일 저장 (시험용 · 임시) ─────────────────────────
interface FileDb {
  auth: { hash?: string };
  settings: Partial<SiteSettings>;
  libraries: Library[];
  books: BookDetail[];
}
const DATA_DIR = process.env.EBK_DATA_DIR || (process.env.VERCEL ? path.join(os.tmpdir(), "ebk-data") : path.join(process.cwd(), ".data"));
export const FILES_DIR = path.join(DATA_DIR, "files");
const DB_FILE = path.join(DATA_DIR, "db.json");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const summary = (b: BookDetail): BookSummary => {
  const { pages, thumbs: _thumbs, ...rest } = b;
  // 예전에 저장된 책에는 없는 값일 수 있어 기본값을 채움
  return { ...rest, preview_pages: rest.preview_pages ?? 0, link_url: rest.link_url ?? "", page_count: pages.length };
};
const bySort = <T extends { sort: number; created_at: string }>(a: T, b: T) => a.sort - b.sort || a.created_at.localeCompare(b.created_at);

let queue: Promise<unknown> = Promise.resolve();
class FileStore implements Store {
  kind = "file" as const;
  filesBase = "/api/files/";

  private async read(): Promise<FileDb> {
    try {
      return JSON.parse(await fs.readFile(DB_FILE, "utf8")) as FileDb;
    } catch {
      return { auth: {}, settings: {}, libraries: [], books: [] };
    }
  }
  /** 읽고-고치고-쓰기를 한 번에 하나씩만 */
  private mutate<T>(fn: (db: FileDb) => T | Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      const db = await this.read();
      const out = await fn(db);
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.writeFile(DB_FILE, JSON.stringify(db));
      return out;
    });
    queue = run.catch(() => {});
    return run;
  }
  async state() {
    const db = await this.read();
    const shown = new Set(db.libraries.filter((l) => !l.hidden).map((l) => l.id));
    return {
      settings: withDefaults(db.settings),
      libraries: db.libraries.filter((l) => !l.hidden).sort(bySort),
      books: db.books
        .filter((b) => !b.hidden && (!b.library_id || shown.has(b.library_id)))
        .sort(bySort)
        .map(summary),
      has_password: !!db.auth.hash,
    };
  }
  async book(id: string) {
    const db = await this.read();
    const b = db.books.find((x) => x.id === id);
    if (!b) return null;
    const lib = db.libraries.find((l) => l.id === b.library_id && !l.hidden);
    const cut = b.preview_pages > 0 && b.preview_pages < b.pages.length ? b.preview_pages : b.pages.length;
    return {
      book: { ...b, pages: b.pages.slice(0, cut), thumbs: b.thumbs.slice(0, cut), page_count: b.pages.length },
      library: lib ? { id: lib.id, name: lib.name } : null,
    };
  }
  setup(token: string) {
    return this.mutate((db) => {
      if (db.auth.hash || token.length < 32) return false;
      db.auth.hash = sha(token);
      return true;
    });
  }
  async login(token: string) {
    const db = await this.read();
    if (!db.auth.hash) return "setup" as const;
    return db.auth.hash === sha(token) ? ("ok" as const) : ("bad" as const);
  }
  admin(token: string, action: string, p: Record<string, unknown>) {
    return this.mutate((db): Record<string, unknown> => {
      if (!db.auth.hash) throw new UnauthorizedError("setup");
      if (db.auth.hash !== sha(token)) throw new UnauthorizedError();
      const now = new Date().toISOString();
      switch (action) {
        case "admin_state":
          return { settings: withDefaults(db.settings), libraries: [...db.libraries].sort(bySort), books: [...db.books].sort(bySort).map(summary) };
        case "save_library": {
          const old = db.libraries.find((l) => l.id === p.id);
          const base: Library = old ?? {
            id: String(p.id),
            name: "",
            description: "",
            hidden: false,
            sort: Math.max(0, ...db.libraries.map((l) => l.sort)) + 1,
            created_at: now,
          };
          const next = { ...base, ...(p as Partial<Library>), id: base.id };
          if (old) Object.assign(old, next);
          else db.libraries.push(next);
          return { library: next };
        }
        case "delete_library":
          db.libraries = db.libraries.filter((l) => l.id !== p.id);
          db.books.forEach((b) => b.library_id === p.id && (b.library_id = null));
          return { ok: true };
        case "save_book": {
          const old = db.books.find((b) => b.id === p.id);
          const base: BookDetail = old ?? {
            id: String(p.id),
            library_id: null,
            title: "",
            author: "",
            description: "",
            cover: "",
            pages: [],
            thumbs: [],
            page_w: 0,
            page_h: 0,
            page_count: 0,
            hidden: false,
            preview_pages: 0,
            link_url: "",
            sort: Math.max(0, ...db.books.map((b) => b.sort)) + 1,
            created_at: now,
            updated_at: now,
          };
          const before = old ? [...old.pages, ...old.thumbs, old.cover] : [];
          const next: BookDetail = { ...base, ...(p as Partial<BookDetail>), id: base.id, updated_at: now };
          const keep = new Set([...next.pages, ...next.thumbs, next.cover]);
          if (old) Object.assign(old, next);
          else db.books.push(next);
          return { book: summary(next), removed: before.filter((x) => x && !keep.has(x)) };
        }
        case "delete_book": {
          const old = db.books.find((b) => b.id === p.id);
          db.books = db.books.filter((b) => b.id !== p.id);
          return { removed: old ? [...old.pages, ...old.thumbs, old.cover].filter(Boolean) : [] };
        }
        case "reorder": {
          const ids = (p.ids as string[]) ?? [];
          const rows: { id: string; sort: number }[] = p.kind === "libraries" ? db.libraries : db.books;
          rows.forEach((r) => {
            const i = ids.indexOf(r.id);
            if (i >= 0) r.sort = i + 1;
          });
          return { ok: true };
        }
        case "save_settings":
          db.settings = withDefaults({ ...db.settings, ...(p as Partial<SiteSettings>) });
          return { settings: db.settings };
        case "set_password":
          if (String(p.token ?? "").length < 32) throw new Error("bad password");
          db.auth.hash = sha(String(p.token));
          return { ok: true };
        case "tickets":
          return { ok: true };
        default:
          throw new Error("unknown action");
      }
    });
  }
  uploadTarget(): UploadTarget {
    return { mode: "file" };
  }
  async removeFiles(_token: string, paths: string[]) {
    await Promise.all(paths.filter((p) => PATH_RE.test(p)).map((p) => fs.rm(path.join(FILES_DIR, p), { force: true })));
  }
}

let _store: Store | null = null;
export function store(): Store {
  if (_store) return _store;
  if (!FORCE_FILE_STORE && SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY) {
    _store = new RpcStore(createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } }));
  } else {
    _store = new FileStore();
  }
  return _store;
}

/** 한 번의 화면 요청 안에서는 한 번만 읽기 */
export const getState = cache(() => store().state());
export const getBook = cache((id: string) => store().book(id));
