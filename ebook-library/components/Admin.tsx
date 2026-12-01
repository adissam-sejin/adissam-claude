"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Cover } from "@/components/Shelf";
import { Mark } from "@/components/SiteHeader";
import { Api, importBook, importCover } from "@/lib/importer";
import { BookSummary, Library, SiteSettings } from "@/lib/types";

interface Data {
  settings: SiteSettings;
  libraries: Library[];
  books: BookSummary[];
  kind: "supabase" | "file";
  files_base: string;
  temporary: boolean;
}
interface Job {
  id: string;
  name: string;
  done: number;
  total: number;
  status: "wait" | "run" | "done" | "fail";
  error?: string;
}
interface Task {
  job: string;
  kind: "pdf" | "images";
  files: File[];
  bookId: string;
  /** 새 책일 때만: 제목과 넣을 책장 */
  create?: { title: string; library_id: string | null };
}

const ALL = "all";
const LOOSE = "none";
const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f: File) => /^image\/(png|jpeg|webp)$/.test(f.type);
const baseName = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || "제목 없는 책";

export default function Admin({ authed: authed0, hasPassword, siteName }: { authed: boolean; hasPassword: boolean; siteName: string }) {
  const [authed, setAuthed] = useState(authed0);
  if (!authed) return <Login setup={!hasPassword} siteName={siteName} onDone={() => setAuthed(true)} />;
  return <Desk onLogout={() => setAuthed(false)} />;
}

// ───────────────────────── 로그인 / 비밀번호 만들기 ─────────────────────────
function Login({ setup, siteName, onDone }: { setup: boolean; siteName: string; onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setup && pw !== pw2) return setErr("두 비밀번호가 서로 달라요");
    setBusy(true);
    setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw, setup }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) onDone();
    else setErr(j.error === "setup" ? "아직 비밀번호가 없어요. 새로고침해 주세요" : j.error || "다시 시도해 주세요");
  };
  return (
    <div className="login">
      <form onSubmit={submit}>
        <Mark size={40} />
        <h1>{setup ? "관리자 비밀번호 만들기" : "관리자 로그인"}</h1>
        <p>{setup ? `${siteName}에 책을 올리고 정리할 때 쓸 비밀번호를 정해 주세요. (6글자 이상)` : "책을 올리고 정리하려면 비밀번호를 넣어 주세요."}</p>
        <label className="field">
          <span>비밀번호</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete={setup ? "new-password" : "current-password"} required />
        </label>
        {setup && (
          <label className="field">
            <span>비밀번호 한 번 더</span>
            <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required />
          </label>
        )}
        <button className="btn primary" disabled={busy || !pw}>
          {busy ? "확인하는 중…" : setup ? "비밀번호 만들고 시작하기" : "들어가기"}
        </button>
        {err && <p className="err">{err}</p>}
        <Link href="/">← 책장으로 돌아가기</Link>
      </form>
    </div>
  );
}

// ───────────────────────── 관리 화면 ─────────────────────────
function Desk({ onLogout }: { onLogout: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [sel, setSel] = useState<string>(ALL);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const [editBook, setEditBook] = useState<BookSummary | null>(null);
  const [editLib, setEditLib] = useState<Library | "new" | null>(null);
  const [settings, setSettings] = useState(false);

  const api: Api = useCallback(
    async (action, payload = {}) => {
      const r = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, payload }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) {
        onLogout();
        throw new Error(j.error || "로그인이 필요해요");
      }
      if (!r.ok) throw new Error(j.error || "저장하지 못했어요");
      return j;
    },
    [onLogout],
  );
  /** 실패하면 화면 위에 알려주는 버전 */
  const act = async (action: string, payload: Record<string, unknown> = {}) => {
    setErr("");
    try {
      return await api(action, payload);
    } catch (e) {
      setErr((e as Error).message);
      return null;
    }
  };

  useEffect(() => {
    api("admin_state")
      .then((d) => setData(d as unknown as Data))
      .catch((e) => setErr((e as Error).message));
  }, [api]);

  // ── 올리기 줄 세우기 (한 번에 한 권씩) ──
  const queue = useRef<Task[]>([]);
  const working = useRef(false);
  const patchJob = (id: string, p: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j)));
  const pump = async () => {
    if (working.current) return;
    working.current = true;
    for (let t = queue.current.shift(); t; t = queue.current.shift()) {
      const task = t;
      patchJob(task.job, { status: "run" });
      try {
        const got = await importBook(task.kind, task.files, task.bookId, api, (done, total) => patchJob(task.job, { done, total }));
        const saved = await api("save_book", { id: task.bookId, ...got, ...(task.create ?? {}) });
        const book = saved.book as BookSummary;
        setData((d) => d && { ...d, books: [...d.books.filter((b) => b.id !== book.id), book].sort((a, b) => a.sort - b.sort) });
        patchJob(task.job, { status: "done" });
      } catch (e) {
        patchJob(task.job, { status: "fail", error: (e as Error).message || "올리지 못했어요" });
      }
    }
    working.current = false;
  };
  const enqueue = (task: Omit<Task, "job">, name: string) => {
    const job = crypto.randomUUID();
    setJobs((js) => [...js, { id: job, name, done: 0, total: 0, status: "wait" }]);
    queue.current.push({ ...task, job });
    void pump();
  };
  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list);
    const library_id = sel === ALL || sel === LOOSE ? null : sel;
    const pdfs = files.filter(isPdf);
    const images = files.filter(isImage);
    if (!pdfs.length && !images.length) return setErr("PDF 또는 그림(JPG·PNG) 파일을 올려 주세요");
    setErr("");
    for (const f of pdfs) enqueue({ kind: "pdf", files: [f], bookId: crypto.randomUUID(), create: { title: baseName(f.name), library_id } }, f.name);
    if (images.length) {
      const first = [...images].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))[0];
      const title = baseName(first.name).replace(/[\s\-_.]*\d+$/, "") || baseName(first.name);
      enqueue({ kind: "images", files: images, bookId: crypto.randomUUID(), create: { title, library_id } }, `${title} (그림 ${images.length}장)`);
    }
  };
  const busyUpload = jobs.some((j) => j.status === "wait" || j.status === "run");
  useEffect(() => {
    if (!busyUpload) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busyUpload]);

  if (!data) {
    return (
      <div className="login">
        <p className="hint">{err || "불러오는 중…"}</p>
      </div>
    );
  }

  const libs = data.libraries;
  const lib = libs.find((l) => l.id === sel) ?? null;
  const looseCount = data.books.filter((b) => !b.library_id).length;
  const books = data.books.filter((b) => (sel === ALL ? true : sel === LOOSE ? !b.library_id : b.library_id === sel));

  const moveBook = async (b: BookSummary, step: -1 | 1) => {
    const i = books.findIndex((x) => x.id === b.id);
    const other = books[i + step];
    if (!other) return;
    const order = data.books.map((x) => x.id);
    const a = order.indexOf(b.id);
    const c = order.indexOf(other.id);
    [order[a], order[c]] = [order[c], order[a]];
    setData({ ...data, books: order.map((id, n) => ({ ...data.books.find((x) => x.id === id)!, sort: n + 1 })) });
    await act("reorder", { kind: "books", ids: order });
  };
  const moveLib = async (l: Library, step: -1 | 1) => {
    const order = libs.map((x) => x.id);
    const a = order.indexOf(l.id);
    if (!order[a + step]) return;
    [order[a], order[a + step]] = [order[a + step], order[a]];
    setData({ ...data, libraries: order.map((id, n) => ({ ...libs.find((x) => x.id === id)!, sort: n + 1 })) });
    await act("reorder", { kind: "libraries", ids: order });
  };
  const removeLib = async (l: Library) => {
    const count = data.books.filter((b) => b.library_id === l.id).length;
    if (!window.confirm(`"${l.name}" 책장을 지울까요?${count ? `\n안에 있는 책 ${count}권은 지워지지 않고 "책장 없음"으로 옮겨집니다.` : ""}`)) return;
    if (!(await act("delete_library", { id: l.id }))) return;
    setData({ ...data, libraries: libs.filter((x) => x.id !== l.id), books: data.books.map((b) => (b.library_id === l.id ? { ...b, library_id: null } : b)) });
    setSel(ALL);
  };
  const logout = async () => {
    await fetch("/api/logout", { method: "POST" });
    onLogout();
  };

  return (
    <div className="adm">
      <div className="adm-top">
        <div className="wrap">
          <Mark size={28} />
          <b>{data.settings.site_name}</b>
          <span className="tag">관리자</span>
          <span className="sp" />
          <Link className="btn" href="/" target="_blank">
            책장 보기
          </Link>
          <button className="btn" onClick={() => setSettings(true)}>
            설정
          </button>
          <button className="btn hide-s" onClick={logout}>
            로그아웃
          </button>
        </div>
      </div>
      {data.temporary && (
        <div className="adm-note">
          <div className="wrap">임시 저장 모드예요. 지금 올린 책은 서버가 다시 켜지면 사라집니다 — Supabase 를 연결하면 계속 보관돼요.</div>
        </div>
      )}

      <div className="wrap adm-body">
        <aside className="adm-side">
          <h2>책장</h2>
          <div className="adm-libs">
            <button className={sel === ALL ? "on" : ""} onClick={() => setSel(ALL)}>
              <span>모든 책</span>
              <em>{data.books.length}</em>
            </button>
            {libs.map((l) => (
              <button key={l.id} className={sel === l.id ? "on" : ""} onClick={() => setSel(l.id)}>
                <span>{l.name}</span>
                {l.hidden && <i className="off">숨김</i>}
                <em>{data.books.filter((b) => b.library_id === l.id).length}</em>
              </button>
            ))}
            {looseCount > 0 && (
              <button className={sel === LOOSE ? "on" : ""} onClick={() => setSel(LOOSE)}>
                <span>책장 없음</span>
                <em>{looseCount}</em>
              </button>
            )}
          </div>
          <button className="btn small" onClick={() => setEditLib("new")}>
            + 새 책장
          </button>
        </aside>

        <main className="adm-main">
          <div className="adm-libhead">
            <h1>{lib ? lib.name : sel === LOOSE ? "책장 없음" : "모든 책"}</h1>
            {lib && (
              <>
                <button className="btn small" onClick={() => setEditLib(lib)}>
                  이름·소개 고치기
                </button>
                <button className="btn small" onClick={() => moveLib(lib, -1)} disabled={libs[0]?.id === lib.id} aria-label="책장을 앞으로">
                  ↑ 앞으로
                </button>
                <button className="btn small" onClick={() => moveLib(lib, 1)} disabled={libs[libs.length - 1]?.id === lib.id} aria-label="책장을 뒤로">
                  ↓ 뒤로
                </button>
                <span className="sp" />
                <button className="btn small danger" onClick={() => removeLib(lib)}>
                  책장 지우기
                </button>
              </>
            )}
          </div>
          {lib?.description ? <p className="adm-libdesc">{lib.description}</p> : null}
          {err && <p className="err">{err}</p>}

          <label
            className={`drop${over ? " over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              addFiles(e.dataTransfer.files);
            }}
          >
            <b>{lib ? `"${lib.name}" 책장에 책 올리기` : "책 올리기"}</b>
            <span>PDF 파일을 여기로 끌어다 놓거나, 눌러서 고르세요. PDF 하나가 책 한 권이 됩니다.</span>
            <span>그림(JPG·PNG) 여러 장을 한꺼번에 올리면 파일 이름 순서대로 한 권이 돼요.</span>
            <input
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          {jobs.length > 0 && (
            <div className="jobs">
              {jobs.map((j) => (
                <div key={j.id} className={`job ${j.status}`}>
                  <b>{j.name}</b>
                  <small>
                    {j.status === "wait" && "차례를 기다리는 중"}
                    {j.status === "run" && (j.total ? `${j.done} / ${j.total}쪽 올리는 중` : "파일을 여는 중…")}
                    {j.status === "done" && `다 올렸어요 (${j.total}쪽)`}
                    {j.status === "fail" && (j.error || "올리지 못했어요")}
                  </small>
                  <div className="bar">
                    <i style={{ width: `${j.status === "done" ? 100 : j.total ? (j.done / j.total) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
              {!busyUpload && (
                <button className="btn small ghost" style={{ alignSelf: "flex-start" }} onClick={() => setJobs([])}>
                  올리기 기록 지우기
                </button>
              )}
            </div>
          )}

          {books.length === 0 ? (
            <div className="adm-empty">여기에는 아직 책이 없어요. 위에 PDF를 올려 보세요.</div>
          ) : (
            <div className="adm-grid">
              {books.map((b, i) => (
                <div key={b.id} className="adm-book">
                  <Link className="thumb" href={`/book/${b.id}`} target="_blank" title="새 창에서 열어 보기">
                    <Cover book={b} base={data.files_base} />
                  </Link>
                  <b>{b.title}</b>
                  <small>
                    {b.page_count}쪽{b.hidden && <i className="off">숨김</i>}
                    {sel === ALL && b.library_id && <span>· {libs.find((l) => l.id === b.library_id)?.name}</span>}
                  </small>
                  <div className="row">
                    <button className="btn small sq" onClick={() => moveBook(b, -1)} disabled={i === 0} aria-label={`${b.title} 앞으로 옮기기`}>
                      ←
                    </button>
                    <button className="btn small" onClick={() => setEditBook(b)}>
                      고치기
                    </button>
                    <button className="btn small sq" onClick={() => moveBook(b, 1)} disabled={i === books.length - 1} aria-label={`${b.title} 뒤로 옮기기`}>
                      →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {editLib && (
        <LibraryModal
          lib={editLib === "new" ? null : editLib}
          onClose={() => setEditLib(null)}
          onSave={async (patch) => {
            const id = editLib === "new" ? crypto.randomUUID() : editLib.id;
            const r = await api("save_library", { id, ...patch });
            const saved = r.library as Library;
            setData((d) => d && { ...d, libraries: [...d.libraries.filter((l) => l.id !== saved.id), saved].sort((a, b) => a.sort - b.sort) });
            if (editLib === "new") setSel(saved.id);
            setEditLib(null);
          }}
        />
      )}
      {editBook && (
        <BookModal
          book={editBook}
          libs={libs}
          api={api}
          onClose={() => setEditBook(null)}
          onSaved={(b) => {
            setData((d) => d && { ...d, books: d.books.map((x) => (x.id === b.id ? b : x)) });
            setEditBook(null);
          }}
          onDeleted={(id) => {
            setData((d) => d && { ...d, books: d.books.filter((x) => x.id !== id) });
            setEditBook(null);
          }}
          onReplace={(files) => {
            const b = editBook;
            const pdf = files.find(isPdf);
            const images = files.filter(isImage);
            if (pdf) enqueue({ kind: "pdf", files: [pdf], bookId: b.id }, `${b.title} (파일 바꾸기)`);
            else if (images.length) enqueue({ kind: "images", files: images, bookId: b.id }, `${b.title} (파일 바꾸기)`);
            else return setErr("PDF 또는 그림 파일을 골라 주세요");
            setEditBook(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
      {settings && (
        <SettingsModal
          settings={data.settings}
          api={api}
          onClose={() => setSettings(false)}
          onSaved={(s) => {
            setData((d) => d && { ...d, settings: s });
            setSettings(false);
          }}
          onLogout={logout}
        />
      )}
    </div>
  );
}

// ───────────────────────── 창들 ─────────────────────────
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-in">
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** 저장 버튼 공통 처리: 누르면 잠그고, 실패하면 이유를 보여줌 */
function useSaving() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message || "저장하지 못했어요");
      setBusy(false);
    }
  };
  return { busy, err, run };
}

function LibraryModal({ lib, onClose, onSave }: { lib: Library | null; onClose: () => void; onSave: (p: { name: string; description: string; hidden: boolean }) => Promise<void> }) {
  const [name, setName] = useState(lib?.name ?? "");
  const [description, setDescription] = useState(lib?.description ?? "");
  const [hidden, setHidden] = useState(lib?.hidden ?? false);
  const s = useSaving();
  return (
    <Modal title={lib ? "책장 고치기" : "새 책장"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void s.run(() => onSave({ name, description, hidden }));
        }}
      >
        <label className="field">
          <span>책장 이름</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 2026 수업 자료" maxLength={60} autoFocus required />
        </label>
        <label className="field">
          <span>소개 (없어도 돼요)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          <span>
            이 책장 숨기기
            <small>방문자에게 책장과 그 안의 책이 보이지 않아요.</small>
          </span>
        </label>
        {s.err && <p className="err">{s.err}</p>}
        <div className="modal-actions">
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" disabled={s.busy || !name.trim()}>
            {s.busy ? "저장하는 중…" : "저장"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function BookModal({
  book,
  libs,
  api,
  onClose,
  onSaved,
  onDeleted,
  onReplace,
}: {
  book: BookSummary;
  libs: Library[];
  api: Api;
  onClose: () => void;
  onSaved: (b: BookSummary) => void;
  onDeleted: (id: string) => void;
  onReplace: (files: File[]) => void;
}) {
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [description, setDescription] = useState(book.description);
  const [libraryId, setLibraryId] = useState(book.library_id ?? "");
  const [hidden, setHidden] = useState(book.hidden);
  const [cover, setCover] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);
  const s = useSaving();

  const save = () =>
    s.run(async () => {
      const patch: Record<string, unknown> = { id: book.id, title, author, description, library_id: libraryId || null, hidden };
      if (cover) patch.cover = await importCover(cover, book.id, api);
      const r = await api("save_book", patch);
      onSaved(r.book as BookSummary);
    });
  const remove = () => {
    if (!window.confirm(`"${book.title}" 책을 지울까요? 되돌릴 수 없어요.`)) return;
    void s.run(async () => {
      await api("delete_book", { id: book.id });
      onDeleted(book.id);
    });
  };
  const copy = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/book/${book.id}`).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal title="책 고치기" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span>제목</span>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
        </label>
        <label className="field">
          <span>지은이 (없어도 돼요)</span>
          <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} />
        </label>
        <label className="field">
          <span>책장</span>
          <select value={libraryId} onChange={(e) => setLibraryId(e.target.value)}>
            <option value="">책장 없음</option>
            {libs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>소개 (없어도 돼요)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          <span>
            책장에서 숨기기
            <small>책장에는 안 보이고, 링크를 받은 사람만 열 수 있어요.</small>
          </span>
        </label>
        <div className="modal-files">
          <label className="btn small">
            {cover ? `표지: ${cover.name}` : "표지 그림 바꾸기"}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => setCover(e.target.files?.[0] ?? null)} />
          </label>
          <label className="btn small">
            책 파일 바꾸기
            <input type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.length && onReplace(Array.from(e.target.files))} />
          </label>
          <button type="button" className="btn small" onClick={copy}>
            {copied ? "복사했어요" : "링크 복사"}
          </button>
        </div>
        {!cover && book.cover && <p className="hint">표지는 따로 바꾸지 않으면 첫 쪽이 쓰여요.</p>}
        {s.err && <p className="err">{s.err}</p>}
        <div className="modal-actions">
          <button type="button" className="btn danger" onClick={remove} disabled={s.busy}>
            책 지우기
          </button>
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" disabled={s.busy || !title.trim()}>
            {s.busy ? "저장하는 중…" : "저장"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SettingsModal({ settings, api, onClose, onSaved, onLogout }: { settings: SiteSettings; api: Api; onClose: () => void; onSaved: (s: SiteSettings) => void; onLogout: () => void }) {
  const [name, setName] = useState(settings.site_name);
  const [tagline, setTagline] = useState(settings.tagline);
  const [pw, setPw] = useState("");
  const s = useSaving();
  return (
    <Modal title="설정" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void s.run(async () => {
            if (pw) await api("set_password", { password: pw });
            const r = await api("save_settings", { site_name: name, tagline });
            onSaved(r.settings as SiteSettings);
          });
        }}
      >
        <label className="field">
          <span>사이트 이름</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
        </label>
        <label className="field">
          <span>한 줄 소개</span>
          <input type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={120} />
        </label>
        <label className="field">
          <span>관리자 비밀번호 바꾸기 (바꿀 때만 입력, 6글자 이상)</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={6} />
        </label>
        {s.err && <p className="err">{s.err}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onLogout}>
            로그아웃
          </button>
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" disabled={s.busy || !name.trim()}>
            {s.busy ? "저장하는 중…" : "저장"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
