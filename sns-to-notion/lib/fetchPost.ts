import type { ParsedLink, Platform } from "./platform";

export interface PostData {
  platform: Platform;
  url: string;
  author: string; // @아이디
  authorName?: string;
  text: string; // 본문(캡션)
  imageUrls: string[];
  postedAt?: string; // ISO 날짜
  isVideo?: boolean;
  source: "apify" | "meta" | "manual";
}

const APIFY_ACTORS: Record<Platform, string> = {
  instagram: process.env.APIFY_INSTAGRAM_ACTOR || "apify~instagram-scraper",
  threads: process.env.APIFY_THREADS_ACTOR || "logical_scrapers~threads-post-scraper",
};

/** 게시물 내용을 가져옵니다. Apify 키가 있으면 Apify, 없으면 공개 미리보기 정보(og 태그)로 시도합니다. */
export async function fetchPost(link: ParsedLink): Promise<PostData> {
  const token = process.env.APIFY_TOKEN;
  if (token) {
    const post = await fetchViaApify(link, token);
    if (post.text || post.imageUrls.length) return post;
  }
  const meta = await fetchViaMeta(link);
  if (meta && (meta.text || meta.imageUrls.length)) return meta;
  throw new Error(
    token
      ? "게시물 내용을 읽지 못했어요. 비공개 계정이거나 삭제된 게시물일 수 있어요. 본문을 직접 붙여넣어 주세요."
      : "게시물 내용을 읽지 못했어요. APIFY_TOKEN을 설정하거나, 본문을 직접 붙여넣어 주세요.",
  );
}

async function fetchViaApify(link: ParsedLink, token: string): Promise<PostData> {
  const actor = APIFY_ACTORS[link.platform];
  const input =
    link.platform === "instagram"
      ? { directUrls: [link.url], resultsType: "posts", resultsLimit: 1 }
      : { startUrls: [{ url: link.url }], includeReplies: false, maxReplies: 0 };

  const res = await fetch(
    `https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?timeout=180&clean=true`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(200_000),
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Apify 오류 (${res.status}): ${body.slice(0, 200)}`);
  }
  const items = (await res.json()) as Record<string, unknown>[];
  const item = items.find((it) => !it.error) ?? items[0];
  if (!item) throw new Error("Apify에서 게시물을 찾지 못했어요.");
  if (item.error) throw new Error(`Apify: ${String(item.errorDescription || item.error)}`);

  return link.platform === "instagram" ? mapInstagram(item, link) : mapThreads(item, link);
}

function mapInstagram(it: Record<string, unknown>, link: ParsedLink): PostData {
  const images: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v.startsWith("http") && !images.includes(v)) images.push(v);
  };
  if (Array.isArray(it.images)) it.images.forEach(push);
  if (Array.isArray(it.childPosts)) {
    for (const c of it.childPosts as Record<string, unknown>[]) push(c.displayUrl);
  }
  if (!images.length) push(it.displayUrl);
  return {
    platform: "instagram",
    url: link.url,
    author: it.ownerUsername ? `@${it.ownerUsername}` : "",
    authorName: str(it.ownerFullName),
    text: str(it.caption) ?? "",
    imageUrls: images,
    postedAt: str(it.timestamp),
    isVideo: it.type === "Video" || Boolean(it.videoUrl),
    source: "apify",
  };
}

/** Threads 스크래퍼는 결과 모양이 바뀔 수 있어서, 이름으로 필드를 넉넉하게 찾습니다. */
function mapThreads(it: Record<string, unknown>, link: ParsedLink): PostData {
  const texts: string[] = [];
  const images: string[] = [];
  let username = "";
  let fullName: string | undefined;
  let postedAt: string | undefined;

  const walk = (v: unknown, key: string, depth: number) => {
    if (depth > 6 || v == null) return;
    if (/repl(y|ies)|comments?/i.test(key)) return; // 댓글은 제외
    if (typeof v === "string") {
      const k = key.toLowerCase();
      if (/^(text|caption|content|body|post_?text)$/.test(k) && v.trim()) texts.push(v.trim());
      else if (/^(username|user_?name|handle)$/.test(k) && !username) username = v.replace(/^@/, "");
      else if (/^(full_?name|display_?name|name)$/.test(k) && !fullName && depth <= 2) fullName = v;
      else if (/(timestamp|created_?at|taken_?at|date|published)/.test(k) && !postedAt) postedAt = toIso(v);
      else if (/^https?:\/\//.test(v) && /(image|photo|display|thumbnail|media|url)/.test(k) && !/profile|avatar|pic/.test(k) && looksLikeImage(v) && !images.includes(v)) images.push(v);
      return;
    }
    if (typeof v === "number" && /(timestamp|created_?at|taken_?at)/i.test(key) && !postedAt) {
      postedAt = toIso(v);
      return;
    }
    if (Array.isArray(v)) v.forEach((x) => walk(x, key, depth + 1));
    else if (typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, k, depth + 1);
    }
  };
  walk(it, "", 0);

  const fromUrl = link.url.match(/\/@([^/]+)\//)?.[1] ?? "";
  // 가장 긴 텍스트가 본문일 가능성이 높아요. (중복 제거)
  const text = [...new Set(texts)].sort((a, b) => b.length - a.length)[0] ?? "";
  return {
    platform: "threads",
    url: link.url,
    author: `@${username || fromUrl}`,
    authorName: fullName,
    text,
    imageUrls: images.slice(0, 20),
    postedAt,
    source: "apify",
  };
}

/** 로그인 없이 공개 페이지의 미리보기(og) 정보를 읽습니다. 막히는 경우가 많아 보조 수단입니다. */
async function fetchViaMeta(link: ParsedLink): Promise<PostData | null> {
  try {
    const res = await fetch(link.url, {
      headers: { "User-Agent": "sns-to-notion/1.0 (+link preview)", "Accept-Language": "ko,en;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const meta = (prop: string) => {
      const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i");
      const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
      const m = html.match(re) ?? html.match(re2);
      return m ? decodeEntities(m[1]) : undefined;
    };
    const title = meta("og:title") ?? "";
    let text = meta("og:description") ?? meta("description") ?? "";
    // 인스타 형식: "좋아요 12개, 댓글 3개 - user님, 2026년 1월 1일: "캡션""
    const quoted = text.match(/:\s*["“](.*)["”]\s*\.?$/s);
    if (quoted) text = quoted[1];
    if (/log ?in|로그인/i.test(title) && !text) return null;
    const image = meta("og:image");
    const author =
      link.platform === "threads"
        ? `@${link.url.match(/\/@([^/]+)\//)?.[1] ?? ""}`
        : (title.match(/@([\w.]+)/)?.[0] ?? "");
    return {
      platform: link.platform,
      url: link.url,
      author,
      text: text.trim(),
      imageUrls: image ? [image] : [],
      source: "meta",
    };
  } catch {
    return null;
  }
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v ? v : undefined;
}
function toIso(v: string | number): string | undefined {
  const n = typeof v === "number" ? v : Number(v);
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
function looksLikeImage(u: string) {
  return /\.(jpe?g|png|webp|heic)(\?|$)/i.test(u) || /scontent|cdninstagram|fbcdn/i.test(u);
}
function decodeEntities(s: string) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
