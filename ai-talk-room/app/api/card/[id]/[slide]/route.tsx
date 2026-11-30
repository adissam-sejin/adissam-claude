import { ImageResponse } from "next/og";
import sharp from "sharp";
import { store } from "@/lib/store";

export const runtime = "nodejs";

/** 구글 폰트에서 필요한 글자만 잘라 받아온다(한글 카드 렌더링용) */
async function loadFont(text: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@${weight}&text=${encodeURIComponent(text)}`)
    ).text();
    const m = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
    if (!m) return null;
    return await (await fetch(m[1])).arrayBuffer();
  } catch {
    return null;
  }
}

/** 인스타 카드뉴스 이미지 (1080x1350, JPEG — 인스타 API는 JPEG만 받음) */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; slide: string }> }) {
  const { id, slide } = await ctx.params;
  const { post, brand_name } = await store().cardData(id);
  if (!post) return new Response("not found", { status: 404 });
  const settings = { brand_name };
  const slides = post.slides.length ? post.slides : [{ heading: post.title, body: "" }];
  const idx = Math.max(0, Math.min(parseInt(slide, 10) || 0, slides.length - 1));
  const s = slides[idx];
  const isCover = idx === 0;
  const isLast = idx === slides.length - 1 && slides.length > 1;
  const brand = settings.brand_name;
  const page = `${idx + 1} / ${slides.length}`;

  const allText = s.heading + s.body + brand + page + "0123456789/";
  const [bold, regular] = await Promise.all([loadFont(allText, 900), loadFont(allText, 500)]);
  const fonts = [
    ...(bold ? [{ name: "NotoKR", data: bold, weight: 900 as const, style: "normal" as const }] : []),
    ...(regular ? [{ name: "NotoKR", data: regular, weight: 500 as const, style: "normal" as const }] : []),
  ];

  const bg = isCover ? "#FEE500" : isLast ? "#191919" : "#FFFFFF";
  const fg = isLast ? "#FFFFFF" : "#191919";

  const img = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: bg,
          color: fg,
          padding: "90px 90px 80px",
          fontFamily: "NotoKR",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, fontWeight: 500, opacity: 0.7 }}>
          <span>{brand}</span>
          <span>{page}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          {!isCover && !isLast && (
            <div style={{ display: "flex", width: 120, height: 14, background: "#FEE500", borderRadius: 7 }} />
          )}
          <div style={{ display: "flex", fontSize: isCover ? 104 : 78, fontWeight: 900, lineHeight: 1.25, letterSpacing: -2, wordBreak: "keep-all" }}>
            {s.heading}
          </div>
          {s.body && (
            <div style={{ display: "flex", fontSize: isCover ? 46 : 48, fontWeight: 500, lineHeight: 1.5, whiteSpace: "pre-wrap", opacity: 0.85, wordBreak: "keep-all" }}>
              {s.body}
            </div>
          )}
        </div>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 500, opacity: 0.6 }}>
          {isCover ? "옆으로 넘겨보세요 →" : isLast ? "저장 · 공유 · 팔로우" : " "}
        </div>
      </div>
    ),
    { width: 1080, height: 1350, fonts: fonts.length ? fonts : undefined },
  );
  const png = Buffer.from(await img.arrayBuffer());
  const jpg = await sharp(png).jpeg({ quality: 92 }).toBuffer();
  return new Response(new Uint8Array(jpg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=60" },
  });
}
