import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { promises as fs } from "fs";
import path from "path";
import { DEFAULT_SETTINGS, Message, Post, PostStatus, Settings } from "./types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";

/**
 * 저장소: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY 가 있으면 Supabase(Postgres),
 * 없으면 로컬 JSON 파일(.data/db.json, Vercel에서는 /tmp — 재시작 시 사라짐).
 */
export interface Store {
  kind: "supabase" | "file";
  listPosts(): Promise<Post[]>;
  getPost(id: string): Promise<Post | null>;
  createPost(p: Post): Promise<Post>;
  /** expect 를 주면 현재 상태가 expect 일 때만 바꾼다(작업 선점용). 못 바꾸면 null */
  updatePost(id: string, patch: Partial<Post>, expect?: PostStatus | PostStatus[]): Promise<Post | null>;
  deletePost(id: string): Promise<void>;
  listMessages(limit?: number): Promise<Message[]>;
  addMessage(m: Message): Promise<Message>;
  updateMessage(id: string, patch: Partial<Message>, expectState?: Message["state"]): Promise<Message | null>;
  getSettings(): Promise<Settings>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
  /** 여러 기기가 동시에 같은 AI 차례를 실행하지 않도록 잠금 */
  claimLock(name: string, ms: number): Promise<boolean>;
  releaseLock(name: string): Promise<void>;
  /** 생성 이미지 저장/읽기 (읽기는 uuid 로 공개) */
  addImage(img: { id: string; mime: string; data: string; prompt: string }): Promise<void>;
  getImage(id: string): Promise<{ mime: string; data: string } | null>;
  /** 인스타 카드 이미지용 공개 정보 (로그인 없이) */
  cardData(id: string): Promise<{ post: Post | null; brand_name: string }>;
  /** 입장 비밀번호 토큰 확인 (DB에 비밀번호를 두는 방식일 때) */
  checkToken?(token: string): Promise<boolean>;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("unauthorized");
  }
}

/** 요청마다 쿠키의 입장 토큰을 넣어 둔다 (lib/ctx.ts) */
let authToken = "";
export function setAuthToken(t: string) {
  authToken = t;
}

export function newId() {
  return crypto.randomUUID();
}
export function now() {
  return new Date().toISOString();
}

// ───────────────────────── Supabase ─────────────────────────
/** 다른 앱과 같은 DB를 쓸 때 표 이름이 겹치지 않도록 접두어 (예: "akr_") */
const P = process.env.SUPABASE_TABLE_PREFIX || "";
const T = { posts: P + "posts", messages: P + "messages", settings: P + "settings", locks: P + "locks" };
class SupabaseStore implements Store {
  kind = "supabase" as const;
  constructor(private db: SupabaseClient) {}

  private ok<T>(res: { data: T; error: unknown }): T {
    if (res.error) throw new Error("Supabase 오류: " + JSON.stringify(res.error));
    return res.data;
  }
  async listPosts() {
    return this.ok(await this.db.from(T.posts).select("*").order("created_at", { ascending: false })) as Post[];
  }
  async getPost(id: string) {
    const r = this.ok(await this.db.from(T.posts).select("*").eq("id", id).maybeSingle());
    return (r as Post) ?? null;
  }
  async createPost(p: Post) {
    return this.ok(await this.db.from(T.posts).insert(p).select().single()) as Post;
  }
  async updatePost(id: string, patch: Partial<Post>, expect?: PostStatus | PostStatus[]) {
    let q = this.db.from(T.posts).update({ ...patch, updated_at: now() }).eq("id", id);
    if (expect) q = Array.isArray(expect) ? q.in("status", expect) : q.eq("status", expect);
    const rows = this.ok(await q.select()) as Post[];
    return rows[0] ?? null;
  }
  async deletePost(id: string) {
    this.ok(await this.db.from(T.posts).delete().eq("id", id));
  }
  async listMessages(limit = 300) {
    const rows = this.ok(
      await this.db.from(T.messages).select("*").order("created_at", { ascending: false }).limit(limit),
    ) as Message[];
    return rows.reverse();
  }
  async addMessage(m: Message) {
    return this.ok(await this.db.from(T.messages).insert(m).select().single()) as Message;
  }
  async updateMessage(id: string, patch: Partial<Message>, expectState?: Message["state"]) {
    let q = this.db.from(T.messages).update(patch).eq("id", id);
    if (expectState !== undefined) q = expectState === null ? q.is("state", null) : q.eq("state", expectState);
    const rows = this.ok(await q.select()) as Message[];
    return rows[0] ?? null;
  }
  async getSettings() {
    const r = this.ok(await this.db.from(T.settings).select("value").eq("key", "main").maybeSingle()) as
      | { value: Settings }
      | null;
    return { ...DEFAULT_SETTINGS, ...(r?.value ?? {}) };
  }
  async saveSettings(patch: Partial<Settings>) {
    const merged = { ...(await this.getSettings()), ...patch };
    this.ok(await this.db.from(T.settings).upsert({ key: "main", value: merged }));
    return merged;
  }
  async claimLock(name: string, ms: number) {
    await this.db.from(T.locks).upsert({ name, until: new Date(0).toISOString() }, { onConflict: "name", ignoreDuplicates: true });
    const rows = this.ok(
      await this.db
        .from(T.locks)
        .update({ until: new Date(Date.now() + ms).toISOString() })
        .eq("name", name)
        .lt("until", now())
        .select(),
    ) as unknown[];
    return rows.length > 0;
  }
  async releaseLock(name: string) {
    await this.db.from(T.locks).update({ until: new Date(0).toISOString() }).eq("name", name);
  }
  async cardData(id: string) {
    return { post: await this.getPost(id), brand_name: (await this.getSettings()).brand_name };
  }
  async addImage(img: { id: string; mime: string; data: string; prompt: string }) {
    this.ok(await this.db.from(P + "images").insert(img));
  }
  async getImage(id: string) {
    return (this.ok(await this.db.from(P + "images").select("mime,data").eq("id", id).maybeSingle()) as { mime: string; data: string }) ?? null;
  }
}

// ───────────────────────── Supabase (공개 키 + DB 함수, 기본 배포 방식) ─────────────────────────
class RpcStore implements Store {
  kind = "supabase" as const;
  constructor(private db: SupabaseClient) {}

  private async call<R>(op: string, args: Record<string, unknown> = {}, token = authToken): Promise<R> {
    const { data, error } = await this.db.rpc("akr_api", { p_token: token, p_op: op, p_args: args });
    if (error) {
      if (/unauthorized/.test(error.message)) throw new UnauthorizedError();
      throw new Error("DB 오류: " + error.message);
    }
    return data as R;
  }
  async checkToken(token: string) {
    return !!(await this.call<{ ok: boolean }>("login", {}, token))?.ok;
  }
  listPosts() {
    return this.call<Post[]>("list_posts");
  }
  getPost(id: string) {
    return this.call<Post | null>("get_post", { id });
  }
  createPost(p: Post) {
    return this.call<Post>("create_post", { row: p });
  }
  updatePost(id: string, patch: Partial<Post>, expect?: PostStatus | PostStatus[]) {
    return this.call<Post | null>("update_post", { id, patch, expect: expect ? (Array.isArray(expect) ? expect : [expect]) : null });
  }
  async deletePost(id: string) {
    await this.call("delete_post", { id });
  }
  listMessages(limit = 300) {
    return this.call<Message[]>("list_messages", { limit });
  }
  addMessage(m: Message) {
    return this.call<Message>("add_message", { row: { source: null, role: null, media: null, ...m } });
  }
  updateMessage(id: string, patch: Partial<Message>, expectState?: Message["state"]) {
    return this.call<Message | null>("update_message", { id, patch, has_expect: expectState !== undefined, expect_state: expectState ?? null });
  }
  async getSettings() {
    return { ...DEFAULT_SETTINGS, ...((await this.call<Partial<Settings>>("get_settings")) ?? {}) };
  }
  async saveSettings(patch: Partial<Settings>) {
    return { ...DEFAULT_SETTINGS, ...(await this.call<Partial<Settings>>("save_settings", { patch })) };
  }
  async claimLock(name: string, ms: number) {
    return !!(await this.call<boolean>("claim_lock", { name, ms }));
  }
  async releaseLock(name: string) {
    await this.call("release_lock", { name });
  }
  async addImage(img: { id: string; mime: string; data: string; prompt: string }) {
    await this.call("add_image", img);
  }
  async getImage(id: string) {
    return (await this.call<{ mime: string; data: string } | null>("image", { id }, "")) ?? null;
  }
  async cardData(id: string) {
    const r = await this.call<{ post: Post | null; brand_name: string }>("card", { id }, "");
    return { post: r?.post ?? null, brand_name: r?.brand_name || DEFAULT_SETTINGS.brand_name };
  }
}

// ───────────────────────── Local JSON file ─────────────────────────
interface FileDB {
  posts: Post[];
  messages: Message[];
  settings: Partial<Settings>;
  images?: { id: string; mime: string; data: string; prompt: string }[];
}

class FileStore implements Store {
  kind = "file" as const;
  private lock: Promise<unknown> = Promise.resolve();
  private locks = new Map<string, number>();
  async claimLock(name: string, ms: number) {
    const until = this.locks.get(name) ?? 0;
    if (until > Date.now()) return false;
    this.locks.set(name, Date.now() + ms);
    return true;
  }
  async releaseLock(name: string) {
    this.locks.delete(name);
  }
  async cardData(id: string) {
    return { post: await this.getPost(id), brand_name: (await this.getSettings()).brand_name };
  }
  addImage(img: { id: string; mime: string; data: string; prompt: string }) {
    return this.tx((db) => {
      (db.images ??= []).push(img);
    });
  }
  getImage(id: string) {
    return this.tx((db) => (db.images ?? []).find((i) => i.id === id) ?? null, false);
  }
  constructor(private file: string) {}

  private async read(): Promise<FileDB> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8"));
    } catch {
      return { posts: [], messages: [], settings: {} };
    }
  }
  private async write(db: FileDB) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(db, null, 1));
    await fs.rename(tmp, this.file);
  }
  /** 프로세스 내 직렬화로 읽기-수정-쓰기 경쟁을 막는다 */
  private tx<T>(fn: (db: FileDB) => T | Promise<T>, save = true): Promise<T> {
    const run = this.lock.then(async () => {
      const db = await this.read();
      const out = await fn(db);
      if (save) await this.write(db);
      return out;
    });
    this.lock = run.catch(() => undefined);
    return run;
  }
  listPosts() {
    return this.tx((db) => [...db.posts].sort((a, b) => b.created_at.localeCompare(a.created_at)), false);
  }
  getPost(id: string) {
    return this.tx((db) => db.posts.find((p) => p.id === id) ?? null, false);
  }
  createPost(p: Post) {
    return this.tx((db) => {
      db.posts.push(p);
      return p;
    });
  }
  updatePost(id: string, patch: Partial<Post>, expect?: PostStatus | PostStatus[]) {
    return this.tx((db) => {
      const p = db.posts.find((x) => x.id === id);
      if (!p) return null;
      if (expect && !(Array.isArray(expect) ? expect : [expect]).includes(p.status)) return null;
      Object.assign(p, patch, { updated_at: now() });
      return { ...p };
    });
  }
  deletePost(id: string) {
    return this.tx((db) => {
      db.posts = db.posts.filter((p) => p.id !== id);
    });
  }
  listMessages(limit = 300) {
    return this.tx((db) => db.messages.slice(-limit), false);
  }
  addMessage(m: Message) {
    return this.tx((db) => {
      db.messages.push(m);
      return m;
    });
  }
  updateMessage(id: string, patch: Partial<Message>, expectState?: Message["state"]) {
    return this.tx((db) => {
      const m = db.messages.find((x) => x.id === id);
      if (!m) return null;
      if (expectState !== undefined && m.state !== expectState) return null;
      Object.assign(m, patch);
      return { ...m };
    });
  }
  getSettings() {
    return this.tx((db) => ({ ...DEFAULT_SETTINGS, ...db.settings }), false);
  }
  saveSettings(patch: Partial<Settings>) {
    return this.tx((db) => {
      db.settings = { ...db.settings, ...patch };
      return { ...DEFAULT_SETTINGS, ...db.settings };
    });
  }
}

let cached: Store | null = null;
export function store(): Store {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    // 비밀키를 넣은 경우: 서버가 표에 직접 접근
    cached = new SupabaseStore(createClient(url, key, { auth: { persistSession: false } }));
  } else if (process.env.AKR_FILE_STORE === "1") {
    // 내 컴퓨터에서 DB 없이 시험할 때
    const dir = process.env.VERCEL ? "/tmp/ai-talk-room" : path.join(process.cwd(), ".data");
    cached = new FileStore(path.join(dir, "db.json"));
  } else {
    // 기본: 공개 키 + DB 함수(입장 비밀번호 확인) — Vercel 설정 없이 동작
    cached = new RpcStore(createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } }));
  }
  return cached;
}
