export interface DownloadedImage {
  url: string;
  data: Buffer;
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
}

const MAX_BYTES = 4.5 * 1024 * 1024; // Claude 이미지 한도(5MB) 안쪽

/** 게시물 이미지를 내려받습니다. 실패한 이미지는 조용히 건너뜁니다. */
export async function downloadImages(urls: string[], max: number): Promise<DownloadedImage[]> {
  const results = await Promise.all(
    urls.slice(0, max).map(async (url): Promise<DownloadedImage | null> => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) return null;
        const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
        const mediaType = (
          ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(type)
            ? type
            : type === "image/jpg"
              ? "image/jpeg"
              : null
        ) as DownloadedImage["mediaType"] | null;
        if (!mediaType) return null;
        const data = Buffer.from(await res.arrayBuffer());
        if (data.length === 0 || data.length > MAX_BYTES) return null;
        return { url, data, mediaType };
      } catch {
        return null;
      }
    }),
  );
  return results.filter((x): x is DownloadedImage => x !== null);
}
