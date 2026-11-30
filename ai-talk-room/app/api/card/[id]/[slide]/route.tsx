import { ImageResponse } from "next/og";
import sharp from "sharp";
import { store } from "@/lib/store";

export const runtime = "nodejs";

/** 구글 폰트에서 필요한 글자만 잘라 받아온다(한글 렌더링용) */
async function loadFont(family: string, text: string, weight?: number): Promise<ArrayBuffer | null> {
  try {
    const fam = family.replace(/ /g, "+") + (weight ? `:wght@${weight}` : "");
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${fam}&text=${encodeURIComponent(text)}`)).text();
    const m = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
    if (!m) return null;
    return await (await fetch(m[1])).arrayBuffer();
  } catch {
    return null;
  }
}

const INK = "#2B2A2A";
const RED = "#E1251A";
const PAPER = "#F4F1EA";
const AMBER = "#FFBF00";

/**
 * 인스타 카드뉴스(1080x1350) / 유튜브 썸네일(1280x720) 이미지. JPEG (인스타 API는 JPEG만 받음)
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; slide: string }> }) {
  const { id, slide } = await ctx.params;
  const { post, brand_name } = await store().cardData(id);
  if (!post) return new Response("not found", { status: 404 });
  const slides = post.slides.length ? post.slides : [{ heading: post.title, body: "" }];
  const idx = Math.max(0, Math.min(parseInt(slide, 10) || 0, slides.length - 1));
  const s = slides[idx];
  const youtube = post.platform === "youtube";
  const W = youtube ? 1280 : 1080;
  const H = youtube ? 720 : 1350;
  const page = `${idx + 1} / ${slides.length}`;

  const allText = s.heading + s.body + brand_name + page + "0123456789/→·저장공유팔로우옆으로넘겨보세요";
  const [display, body] = await Promise.all([loadFont("Do Hyeon", allText), loadFont("IBM Plex Sans KR", allText, 600)]);
  const fonts = [
    ...(display ? [{ name: "Display", data: display, weight: 400 as const, style: "normal" as const }] : []),
    ...(body ? [{ name: "Body", data: body, weight: 600 as const, style: "normal" as const }] : []),
  ];

  let el: React.ReactElement;
  if (youtube) {
    const dark = idx % 2 === 1;
    el = (
      <div style={{ width: "100%", height: "100%", display: "flex", background: dark ? INK : RED, padding: 40, boxSizing: "border-box" }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            border: `8px solid ${dark ? "#FFFFFF" : INK}`,
            borderRadius: 32,
            padding: "56px 64px",
            background: dark ? "#333232" : RED,
            boxShadow: `14px 14px 0 ${dark ? "#000000" : INK}`,
          }}
        >
          <div style={{ display: "flex", fontFamily: "Body", fontSize: 30, color: "#FFFFFF", opacity: 0.85 }}>{brand_name}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div style={{ display: "flex", fontFamily: "Display", fontSize: 150, lineHeight: 1.05, color: "#FFFFFF", letterSpacing: -2, wordBreak: "keep-all" }}>
              {s.heading}
            </div>
            {s.body && (
              <div style={{ display: "flex", alignSelf: "flex-start", fontFamily: "Display", fontSize: 54, color: INK, background: AMBER, padding: "8px 22px", border: `5px solid ${INK}`, borderRadius: 12 }}>
                {s.body}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  } else {
    const isCover = idx === 0;
    const isLast = idx === slides.length - 1 && slides.length > 1;
    const bg = isCover ? RED : isLast ? INK : PAPER;
    const fg = isCover || isLast ? "#FFFFFF" : INK;
    el = (
      <div style={{ width: "100%", height: "100%", display: "flex", background: bg, padding: 44, boxSizing: "border-box" }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            border: `7px solid ${isLast ? "#FFFFFF" : INK}`,
            borderRadius: 36,
            padding: "64px 64px 56px",
            background: isCover ? RED : isLast ? "#333232" : "#FFFFFF",
            boxShadow: `12px 12px 0 ${isLast ? "#000000" : INK}`,
            color: fg,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "Body", fontSize: 30, opacity: 0.8 }}>
            <span>{brand_name}</span>
            <span>{page}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
            {!isCover && !isLast && <div style={{ display: "flex", width: 110, height: 16, background: RED, border: `4px solid ${INK}` }} />}
            <div style={{ display: "flex", fontFamily: "Display", fontSize: isCover ? 116 : 88, lineHeight: 1.15, wordBreak: "keep-all" }}>{s.heading}</div>
            {s.body && (
              <div style={{ display: "flex", fontFamily: "Body", fontSize: 44, lineHeight: 1.5, whiteSpace: "pre-wrap", opacity: 0.88, wordBreak: "keep-all" }}>
                {s.body}
              </div>
            )}
          </div>
          <div style={{ display: "flex", fontFamily: "Body", fontSize: 30, opacity: 0.7 }}>
            {isCover ? "옆으로 넘겨보세요 →" : isLast ? "저장 · 공유 · 팔로우" : " "}
          </div>
        </div>
      </div>
    );
  }

  const img = new ImageResponse(el, { width: W, height: H, fonts: fonts.length ? fonts : undefined });
  const png = Buffer.from(await img.arrayBuffer());
  const jpg = await sharp(png).jpeg({ quality: 92 }).toBuffer();
  return new Response(new Uint8Array(jpg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=60" },
  });
}
