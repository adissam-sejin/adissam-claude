import { store } from "./store";

/**
 * 카카오톡 "나에게 보내기" 알림.
 * 필요: KAKAO_REST_API_KEY (+ 선택 KAKAO_CLIENT_SECRET), 앱에서 /api/kakao/login 으로 한 번 로그인.
 */
export function kakaoConfigured() {
  return !!process.env.KAKAO_REST_API_KEY;
}

export function baseUrl(reqUrl?: string) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (reqUrl) return new URL(reqUrl).origin;
  return "http://localhost:3000";
}

export function kakaoRedirectUri(reqUrl?: string) {
  return baseUrl(reqUrl) + "/api/kakao/callback";
}

export async function kakaoExchangeCode(code: string, reqUrl: string) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: process.env.KAKAO_REST_API_KEY!,
    redirect_uri: kakaoRedirectUri(reqUrl),
    code,
  });
  if (process.env.KAKAO_CLIENT_SECRET) body.set("client_secret", process.env.KAKAO_CLIENT_SECRET);
  const r = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", body });
  const j = await r.json();
  if (!r.ok) throw new Error("카카오 토큰 발급 실패: " + JSON.stringify(j));
  await store().saveSettings({
    kakao_access_token: j.access_token,
    kakao_refresh_token: j.refresh_token,
    kakao_expires_at: Date.now() + (j.expires_in - 60) * 1000,
  });
}

async function accessToken(): Promise<string | null> {
  const s = await store().getSettings();
  if (!s.kakao_access_token) return null;
  if (s.kakao_expires_at && Date.now() < s.kakao_expires_at) return s.kakao_access_token;
  if (!s.kakao_refresh_token) return null;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: process.env.KAKAO_REST_API_KEY!,
    refresh_token: s.kakao_refresh_token,
  });
  if (process.env.KAKAO_CLIENT_SECRET) body.set("client_secret", process.env.KAKAO_CLIENT_SECRET);
  const r = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", body });
  const j = await r.json();
  if (!r.ok) return null;
  await store().saveSettings({
    kakao_access_token: j.access_token,
    ...(j.refresh_token ? { kakao_refresh_token: j.refresh_token } : {}),
    kakao_expires_at: Date.now() + (j.expires_in - 60) * 1000,
  });
  return j.access_token;
}

/** 실패해도 본 작업을 막지 않도록 에러를 삼키고 결과만 돌려준다 */
export async function kakaoNotify(text: string, link?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!kakaoConfigured()) return { ok: false, error: "KAKAO_REST_API_KEY 미설정" };
    const token = await accessToken();
    if (!token) return { ok: false, error: "카카오 로그인이 필요해요(설정 → 카카오 연결)" };
    const url = link || baseUrl();
    const template = {
      object_type: "text",
      text: text.slice(0, 200),
      link: { web_url: url, mobile_web_url: url },
      button_title: "카톡방 열기",
    };
    const r = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: new URLSearchParams({ template_object: JSON.stringify(template) }),
    });
    if (!r.ok) return { ok: false, error: "카카오 전송 실패: " + (await r.text()) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
