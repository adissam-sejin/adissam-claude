export type Platform = "instagram" | "threads";

export interface ParsedLink {
  platform: Platform;
  url: string; // 추적용 파라미터를 뺀 깔끔한 주소
  code: string; // 게시물 코드
}

/** 공유 텍스트("이 게시물 보세요 https://...") 안에서 첫 번째 링크를 꺼냅니다. */
export function extractUrl(input: string): string | null {
  const m = input.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0] : null;
}

export function parseLink(input: string): ParsedLink | null {
  const raw = extractUrl(input.trim()) ?? input.trim();
  let u: URL;
  try {
    u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "instagram.com" || host === "instagr.am") {
    // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, /username/p/CODE
    const i = parts.findIndex((p) => ["p", "reel", "reels", "tv"].includes(p));
    if (i >= 0 && parts[i + 1]) {
      const kind = parts[i] === "reels" ? "reel" : parts[i];
      const code = parts[i + 1];
      return { platform: "instagram", code, url: `https://www.instagram.com/${kind}/${code}/` };
    }
    return null;
  }

  if (host === "threads.net" || host === "threads.com") {
    // /@user/post/CODE
    const i = parts.indexOf("post");
    if (i >= 1 && parts[i + 1] && parts[i - 1].startsWith("@")) {
      const code = parts[i + 1];
      return { platform: "threads", code, url: `https://www.threads.com/${parts[i - 1]}/post/${code}` };
    }
    return null;
  }
  return null;
}
