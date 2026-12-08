import type { PostData } from "./fetchPost";
import type { DownloadedImage } from "./images";
import type { Summary } from "./summarize";

const API = "https://api.notion.com/v1";
const VERSION = "2022-06-28";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 노션 링크나 ID 어디서든 32자리 ID를 꺼냅니다. */
export function notionId(input: string | undefined): string {
  const hex = (input ?? "").replace(/-/g, "").match(/[0-9a-f]{32}/i)?.[0];
  if (!hex) throw new Error("NOTION_DATABASE_ID가 비어 있거나 올바르지 않아요. 노션 데이터베이스 링크를 넣어 주세요.");
  return hex;
}

async function notion(path: string, init: { method?: string; body?: Json } = {}): Promise<Json> {
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error("NOTION_TOKEN이 설정되지 않았어요.");
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": VERSION,
      "Content-Type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) {
    const hint =
      res.status === 404
        ? " — 데이터베이스 오른쪽 위 ··· → 연결(Connections)에서 이 통합을 추가했는지 확인해 주세요."
        : res.status === 401
          ? " — NOTION_TOKEN을 확인해 주세요."
          : "";
    throw new Error(`노션 오류 (${res.status}): ${data.message ?? "알 수 없는 오류"}${hint}`);
  }
  return data;
}

// ── 데이터베이스 열(속성) 자동 준비 ─────────────────────────────
const WANTED: Record<string, Json> = {
  링크: { url: {} },
  플랫폼: { select: { options: [{ name: "인스타그램", color: "pink" }, { name: "스레드", color: "gray" }] } },
  작성자: { rich_text: {} },
  카테고리: { select: {} },
  태그: { multi_select: {} },
  요약: { rich_text: {} },
  게시일: { date: {} },
  저장일: { created_time: {} },
};

interface Schema {
  titleProp: string;
  usable: Set<string>; // 기대한 형식으로 존재하는 열
}
let cached: { id: string; schema: Schema } | null = null;

async function ensureSchema(dbId: string): Promise<Schema> {
  if (cached?.id === dbId) return cached.schema;
  const db = await notion(`/databases/${dbId}`);
  const props = (db.properties ?? {}) as Record<string, Json>;
  const titleProp = Object.entries(props).find(([, p]) => p.type === "title")?.[0] ?? "이름";

  const missing: Json = {};
  const usable = new Set<string>();
  for (const [name, def] of Object.entries(WANTED)) {
    const type = Object.keys(def)[0];
    if (!props[name]) missing[name] = def;
    else if (props[name].type === type) usable.add(name);
    // 같은 이름에 다른 형식이면 건드리지 않고 비워 둡니다.
  }
  if (Object.keys(missing).length) {
    await notion(`/databases/${dbId}`, { method: "PATCH", body: { properties: missing } });
    Object.keys(missing).forEach((n) => usable.add(n));
  }
  const schema = { titleProp, usable };
  cached = { id: dbId, schema };
  return schema;
}

/** 같은 링크로 이미 저장한 페이지가 있으면 돌려줍니다. */
export async function findExisting(url: string): Promise<{ id: string; url: string } | null> {
  const dbId = notionId(process.env.NOTION_DATABASE_ID);
  const schema = await ensureSchema(dbId);
  if (!schema.usable.has("링크")) return null;
  const r = await notion(`/databases/${dbId}/query`, {
    method: "POST",
    body: { filter: { property: "링크", url: { equals: url } }, page_size: 1 },
  });
  const page = r.results?.[0];
  return page ? { id: page.id, url: page.url } : null;
}

// ── 이미지 업로드 (인스타 이미지 주소는 시간이 지나면 만료돼서, 노션에 직접 올립니다) ──
async function uploadImage(img: DownloadedImage, index: number): Promise<string | null> {
  try {
    const ext = img.mediaType.split("/")[1].replace("jpeg", "jpg");
    const created = await notion("/file_uploads", {
      method: "POST",
      body: { mode: "single_part", filename: `image-${index + 1}.${ext}`, content_type: img.mediaType },
    });
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(img.data)], { type: img.mediaType }), `image-${index + 1}.${ext}`);
    const res = await fetch(`${API}/file_uploads/${created.id}/send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, "Notion-Version": VERSION },
      body: form,
    });
    return res.ok ? (created.id as string) : null;
  } catch {
    return null;
  }
}

// ── 블록 만들기 도우미 ────────────────────────────────────────
function chunks(text: string, size = 1900): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}
const rt = (text: string) => chunks(text).map((c) => ({ type: "text", text: { content: c } }));
const heading = (text: string) => ({ object: "block", type: "heading_2", heading_2: { rich_text: rt(text) } });
const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ object: "block", type: "paragraph", paragraph: { rich_text: rt(p) } }));
const bullet = (text: string) => ({
  object: "block",
  type: "bulleted_list_item",
  bulleted_list_item: { rich_text: rt(text) },
});

export async function createNotionPage(
  post: PostData,
  summary: Summary,
  images: DownloadedImage[],
  note?: string,
): Promise<{ id: string; url: string }> {
  const dbId = notionId(process.env.NOTION_DATABASE_ID);
  const schema = await ensureSchema(dbId);
  const has = (n: string) => schema.usable.has(n);

  const uploads = await Promise.all(images.map((img, i) => uploadImage(img, i)));
  const imageBlocks = images.map((img, i) =>
    uploads[i]
      ? { object: "block", type: "image", image: { type: "file_upload", file_upload: { id: uploads[i] } } }
      : { object: "block", type: "image", image: { type: "external", external: { url: img.url } } },
  );

  const properties: Json = {
    [schema.titleProp]: { title: rt(summary.title.slice(0, 200)) },
  };
  if (has("링크")) properties["링크"] = { url: post.url };
  if (has("플랫폼")) properties["플랫폼"] = { select: { name: post.platform === "instagram" ? "인스타그램" : "스레드" } };
  if (has("작성자") && post.author) properties["작성자"] = { rich_text: rt(post.author) };
  if (has("카테고리")) properties["카테고리"] = { select: { name: summary.category } };
  if (has("태그"))
    properties["태그"] = {
      multi_select: summary.tags
        .slice(0, 10)
        .map((name) => ({ name: name.slice(0, 100) })),
    };
  if (has("요약")) properties["요약"] = { rich_text: rt(summary.summary.slice(0, 1900)) };
  if (has("게시일") && post.postedAt) properties["게시일"] = { date: { start: post.postedAt.slice(0, 10) } };

  const children: Json[] = [
    {
      object: "block",
      type: "callout",
      callout: { icon: { type: "emoji", emoji: "💡" }, rich_text: rt(summary.summary) },
    },
    heading("핵심 포인트"),
    ...summary.key_points.map(bullet),
  ];
  if (summary.image_text.trim()) children.push(heading("이미지 속 내용"), ...paragraphs(summary.image_text));
  if (note?.trim()) children.push(heading("내 메모"), ...paragraphs(note));
  children.push(
    heading("원문"),
    {
      object: "block",
      type: "paragraph",
      paragraph: {
        rich_text: [
          { type: "text", text: { content: `${post.author || "원문"} · ` } },
          { type: "text", text: { content: "게시물 열기", link: { url: post.url } } },
        ],
      },
    },
    ...(post.text ? paragraphs(post.text) : [{ object: "block", type: "paragraph", paragraph: { rich_text: rt("(본문 없음)") } }]),
  );
  if (imageBlocks.length) children.push(heading("이미지"), ...imageBlocks);

  const icon = { type: "emoji", emoji: post.platform === "instagram" ? "📸" : "🧵" };
  const cover = uploads[0]
    ? { type: "file_upload", file_upload: { id: uploads[0] } }
    : images[0]
      ? { type: "external", external: { url: images[0].url } }
      : undefined;

  // 노션은 한 번에 블록 100개까지만 받아서 나눠 보냅니다.
  const body = { parent: { database_id: dbId }, icon, properties, children: children.slice(0, 100) };
  let page: Json;
  try {
    page = await notion("/pages", { method: "POST", body: cover ? { ...body, cover } : body });
  } catch (e) {
    if (!cover) throw e;
    page = await notion("/pages", { method: "POST", body }); // 표지 이미지 문제면 표지 없이 다시 시도
  }
  for (let i = 100; i < children.length; i += 100) {
    await notion(`/blocks/${page.id}/children`, { method: "PATCH", body: { children: children.slice(i, i + 100) } });
  }
  return { id: page.id, url: page.url };
}
