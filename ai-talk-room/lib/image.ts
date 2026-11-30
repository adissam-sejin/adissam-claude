import sharp from "sharp";
import { secret } from "./keys";
import { Member, Message, Settings } from "./types";
import { speakerName } from "./agents";

/**
 * 이미지 담당 AI: Gemini 이미지 모델(generateContent + IMAGE 출력)로 그림을 그린다.
 * 매번 브랜드 비주얼 가이드를 함께 보내서 아디쌤 톤을 유지한다.
 */
const API = process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta";

let cache: { at: number; ids: string[] } | null = null;

function versionKey(id: string) {
  return (id.match(/\d+(\.\d+)?/g) ?? []).map(Number);
}

/** 쓸 수 있는 Gemini 이미지 모델 (정식 → 최신 순) */
export async function listImageModels(): Promise<string[]> {
  const key = secret("GEMINI_API_KEY");
  if (!key) return [];
  if (cache && Date.now() - cache.at < 3600_000) return cache.ids;
  try {
    const r = await fetch(`${API}/models?pageSize=1000&key=${encodeURIComponent(key)}`);
    const j = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
    const ids = (j.models ?? [])
      .filter((m) => /gemini.*image/i.test(m.name) && (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .sort((a, b) => {
        const pa = /preview|exp/.test(a) ? 1 : 0;
        const pb = /preview|exp/.test(b) ? 1 : 0;
        if (pa !== pb) return pa - pb;
        const va = versionKey(a);
        const vb = versionKey(b);
        for (let i = 0; i < Math.max(va.length, vb.length); i++) {
          const d = (vb[i] ?? -1) - (va[i] ?? -1);
          if (d) return d;
        }
        return a.length - b.length;
      });
    cache = { at: Date.now(), ids };
    return ids;
  } catch {
    return [];
  }
}

/** 요청 문장에서 비율 고르기 */
export function pickAspect(text: string): string {
  if (/16\s*:\s*9|유튜브|썸네일|가로|배너/i.test(text)) return "16:9";
  if (/9\s*:\s*16|스토리|릴스|쇼츠|세로/i.test(text)) return "9:16";
  if (/4\s*:\s*5|인스타|카드뉴스|피드/i.test(text)) return "4:5";
  return "1:1";
}

export function imagePrompt(request: string, history: Message[], members: Member[], s: Settings) {
  const recent = history
    .filter((m) => m.kind === "text" || m.kind === "task")
    .slice(-6)
    .map((m) => `[${speakerName(m, members)}] ${m.text.slice(0, 300)}`)
    .join("\n");
  return `너는 "${s.brand_name}" 브랜드 전속 일러스트레이터다. 아래 브랜드 비주얼 가이드를 반드시 지켜서 그림 한 장을 그려라.

${s.brand_style || ""}

## 브랜드
${s.brand_name} — ${s.brand_desc}

## 최근 대화 (맥락 참고)
${recent || "(없음)"}

## 대표님 요청
${request}

그림을 그린 뒤, 어떤 그림인지 한국어 한두 문장으로 짧게 설명해라.`;
}

export interface GeneratedImage {
  mime: string;
  data: string; // base64
  text: string;
  model: string;
}

export async function generateImage(prompt: string, aspect: string, model?: string): Promise<GeneratedImage> {
  const key = secret("GEMINI_API_KEY");
  if (!key) throw new Error("Gemini 키가 없어요 (설정 → AI 키 넣기)");
  const m = model || (await listImageModels())[0];
  if (!m) throw new Error("이 키로 쓸 수 있는 Gemini 이미지 모델을 찾지 못했어요. 멤버 설정에서 모델을 직접 적어 주세요.");

  const call = async (withAspect: boolean) => {
    const r = await fetch(`${API}/models/${m}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          ...(withAspect ? { imageConfig: { aspectRatio: aspect } } : {}),
        },
      }),
    });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };

  let res = await call(true);
  if (!res.ok && res.status === 400) res = await call(false); // 비율 옵션을 모르는 모델
  if (!res.ok) {
    const msg = res.j?.error?.message || `HTTP ${res.status}`;
    if (res.status === 429) throw new Error("Gemini 이미지 사용량이 다 찼어요(무료 한도). 잠시 후 다시 시도하거나 결제 설정이 필요해요.");
    throw new Error("Gemini 이미지 오류: " + String(msg).slice(0, 200));
  }
  const parts = (res.j?.candidates?.[0]?.content?.parts ?? []) as { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } }[];
  const img = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
  const text = parts.map((p) => p.text ?? "").join(" ").trim();
  if (!img) throw new Error(text ? `그림 대신 답만 왔어요: ${text.slice(0, 150)}` : "그림이 오지 않았어요 (안전 정책에 걸렸을 수 있어요).");
  const raw = Buffer.from(img.inlineData?.data ?? img.inline_data!.data, "base64");
  // 용량 줄이기: 가장 긴 변 1600px, JPEG
  const jpg = await sharp(raw).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
  return { mime: "image/jpeg", data: jpg.toString("base64"), text, model: m };
}
