import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { UploadTarget } from "./types";

/**
 * PDF(또는 그림 여러 장)를 브라우저에서 쪽마다 그림으로 바꿔 올립니다.
 * 서버를 거치지 않고 보관함으로 바로 올라가서, 큰 파일도 문제없습니다.
 */
const FULL = 1800; // 본문 그림의 긴 변(px)
const THUMB = 360; // 쪽 목록용 작은 그림
const COVER = 720; // 책장 표지
export const MAX_PAGES = 500;

export interface Imported {
  pages: string[];
  thumbs: string[];
  cover: string;
  page_w: number;
  page_h: number;
}
export type Api = (action: string, payload?: Record<string, unknown>) => Promise<Record<string, unknown>>;

let webp: boolean | null = null;
function useWebp() {
  if (webp === null) {
    const c = document.createElement("canvas");
    c.width = c.height = 2;
    webp = c.toDataURL("image/webp").startsWith("data:image/webp"); // 사파리는 webp 로 못 만들어서 jpg 로
  }
  return webp;
}
function toBlob(canvas: HTMLCanvasElement, quality: number) {
  const type = useWebp() ? "image/webp" : "image/jpeg";
  return new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("그림으로 바꾸지 못했어요"))), type, quality));
}
/** 긴 변이 edge 를 넘지 않게 줄인 새 캔버스 (흰 바탕) */
function fit(src: CanvasImageSource, sw: number, sh: number, edge: number) {
  const k = Math.min(1, edge / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

interface Source {
  count: number;
  render(i: number): Promise<HTMLCanvasElement>;
  close(): void;
}

async function pdfSource(file: File): Promise<Source> {
  const lib = "/pdfjs/pdf.min.mjs";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfjs: any = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ lib);
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: "/pdfjs/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/pdfjs/standard_fonts/",
    }).promise;
  } catch (e) {
    if ((e as Error)?.name === "PasswordException") throw new Error("비밀번호가 걸린 PDF는 올릴 수 없어요");
    throw new Error("PDF를 열지 못했어요. 파일이 깨졌는지 확인해 주세요");
  }
  return {
    count: doc.numPages,
    async render(i) {
      const page = await doc.getPage(i + 1);
      const v1 = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: FULL / Math.max(v1.width, v1.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport, background: "#fff" }).promise;
      page.cleanup();
      return canvas;
    },
    close: () => void doc.destroy(),
  };
}

function imageSource(files: File[]): Source {
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return {
    count: list.length,
    async render(i) {
      const bmp = await createImageBitmap(list[i], { imageOrientation: "from-image" }).catch(() => {
        throw new Error(`"${list[i].name}" 그림을 열지 못했어요`);
      });
      const canvas = fit(bmp, bmp.width, bmp.height, FULL);
      bmp.close();
      return canvas;
    },
    close() {},
  };
}

const clients = new Map<string, SupabaseClient>();
async function send(target: UploadTarget, path: string, blob: Blob) {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (target.mode === "file") {
        const r = await fetch("/api/files/" + path, { method: "PUT", body: blob, headers: { "content-type": blob.type } });
        if (!r.ok) throw new Error("올리기 실패 (" + r.status + ")");
      } else {
        let db = clients.get(target.url);
        if (!db) clients.set(target.url, (db = createClient(target.url, target.key, { auth: { persistSession: false } })));
        const { error } = await db.storage.from(target.bucket).upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: true });
        if (error) throw new Error(error.message);
      }
      return;
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw last instanceof Error ? last : new Error("올리기 실패");
}

const ver = () => Math.random().toString(36).slice(2, 8);
/** 짐작할 수 없는 꼬리표 — 미리보기 책에서 공개하지 않은 쪽의 주소를 맞힐 수 없게 */
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");

/** 책 한 권을 쪽 그림으로 바꿔 올리고, 저장할 경로들을 돌려줍니다 */
export async function importBook(kind: "pdf" | "images", files: File[], bookId: string, api: Api, onProgress: (done: number, total: number) => void): Promise<Imported> {
  const src = kind === "pdf" ? await pdfSource(files[0]) : imageSource(files);
  try {
    const n = src.count;
    if (n < 1) throw new Error("쪽이 하나도 없어요");
    if (n > MAX_PAGES) throw new Error(`쪽이 너무 많아요 (${n}쪽). ${MAX_PAGES}쪽까지 올릴 수 있어요`);
    onProgress(0, n);
    const ext = useWebp() ? "webp" : "jpg";
    const v = ver();
    const name = (k: string, i: number) => `books/${bookId}/${v}-${k}${String(i + 1).padStart(3, "0")}-${secret()}.${ext}`;
    const out: Imported = {
      pages: Array.from({ length: n }, (_, i) => name("p", i)),
      thumbs: Array.from({ length: n }, (_, i) => name("t", i)),
      cover: `books/${bookId}/${v}-cover.${ext}`,
      page_w: 0,
      page_h: 0,
    };
    const { target } = (await api("tickets", { paths: [...out.pages, ...out.thumbs, out.cover] })) as { target: UploadTarget };

    // 그리는 건 한 쪽씩, 올리는 건 동시에 4개까지
    const flying = new Set<Promise<void>>();
    let failed: Error | null = null;
    const push = async (path: string, blob: Blob) => {
      while (flying.size >= 4) await Promise.race(flying);
      const p: Promise<void> = send(target, path, blob)
        .catch((e) => {
          failed = failed ?? (e as Error);
        })
        .finally(() => flying.delete(p));
      flying.add(p);
    };
    for (let i = 0; i < n; i++) {
      const canvas = await src.render(i);
      if (i === 0) {
        out.page_w = canvas.width;
        out.page_h = canvas.height;
        await push(out.cover, await toBlob(fit(canvas, canvas.width, canvas.height, COVER), 0.86));
      }
      await push(out.pages[i], await toBlob(canvas, 0.86));
      await push(out.thumbs[i], await toBlob(fit(canvas, canvas.width, canvas.height, THUMB), 0.72));
      canvas.width = canvas.height = 0; // 메모리 돌려주기
      if (failed) throw failed;
      onProgress(i + 1, n);
    }
    await Promise.all(flying);
    if (failed) throw failed;
    return out;
  } finally {
    src.close();
  }
}

/** 표지만 다른 그림으로 바꾸기 */
export async function importCover(file: File, bookId: string, api: Api): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("그림을 열지 못했어요");
  });
  const canvas = fit(bmp, bmp.width, bmp.height, COVER);
  bmp.close();
  const path = `books/${bookId}/${ver()}-cover.${useWebp() ? "webp" : "jpg"}`;
  const { target } = (await api("tickets", { paths: [path] })) as { target: UploadTarget };
  await send(target, path, await toBlob(canvas, 0.86));
  return path;
}
