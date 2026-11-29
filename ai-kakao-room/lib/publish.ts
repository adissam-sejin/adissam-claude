import { baseUrl } from "./kakao";
import { Platform, Post } from "./types";

export interface PublishResult {
  ok: boolean;
  /** 자동 발행이 불가능해서 대표가 직접 올려야 하는 경우 */
  manual?: boolean;
  url?: string;
  message: string;
}

export function integrationStatus() {
  return {
    claude: !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    supabase: !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    threads: !!process.env.THREADS_ACCESS_TOKEN,
    instagram: !!(process.env.IG_ACCESS_TOKEN && process.env.IG_USER_ID),
    kakao: !!process.env.KAKAO_REST_API_KEY,
    webhook: !!process.env.PUBLISH_WEBHOOK_URL,
    password: !!process.env.APP_PASSWORD,
  };
}

export function fullText(post: Post, limit?: number) {
  const tags = post.hashtags.join(" ");
  let text = tags ? `${post.content}\n\n${tags}` : post.content;
  if (limit && text.length > limit) {
    text = post.content.slice(0, limit - 1) + "…";
  }
  return text;
}

export function manualWriteUrl(p: Platform) {
  if (p === "naver") return "https://blog.naver.com/GoBlogWrite.naver";
  if (p === "tistory")
    return process.env.TISTORY_BLOG_NAME ? `https://${process.env.TISTORY_BLOG_NAME}.tistory.com/manage/newpost` : "https://www.tistory.com/";
  if (p === "instagram") return "https://www.instagram.com/";
  return "https://www.threads.com/";
}

async function postForm(url: string, params: Record<string, string>) {
  const r = await fetch(url, { method: "POST", body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j;
}

// ───────────── Threads (Meta 공식 API) ─────────────
async function publishThreads(post: Post): Promise<PublishResult> {
  const token = process.env.THREADS_ACCESS_TOKEN!;
  const uid = process.env.THREADS_USER_ID || "me";
  const host = "https://graph.threads.net/v1.0";
  const container = await postForm(`${host}/${uid}/threads`, {
    media_type: "TEXT",
    text: fullText(post, 500),
    access_token: token,
  });
  // 컨테이너 생성 직후 바로 발행하면 실패할 수 있어 잠깐 기다린다
  await new Promise((r) => setTimeout(r, 3000));
  const pub = await postForm(`${host}/${uid}/threads_publish`, { creation_id: container.id, access_token: token });
  let url = "";
  try {
    const r = await fetch(`${host}/${pub.id}?fields=permalink&access_token=${encodeURIComponent(token)}`);
    url = (await r.json()).permalink || "";
  } catch {}
  return { ok: true, url, message: "스레드에 발행했어요" };
}

// ───────────── Instagram (Instagram API with Instagram Login / Graph API) ─────────────
export function cardUrl(postId: string, idx: number) {
  return `${baseUrl()}/api/card/${postId}/${idx}?v=${Date.now()}`;
}

async function waitReady(host: string, id: string, token: string) {
  for (let i = 0; i < 15; i++) {
    const r = await fetch(`${host}/${id}?fields=status_code&access_token=${encodeURIComponent(token)}`);
    const j = await r.json();
    if (j.status_code === "FINISHED") return;
    if (j.status_code === "ERROR") throw new Error("인스타 미디어 처리 실패");
    await new Promise((res) => setTimeout(res, 2000));
  }
}

async function publishInstagram(post: Post): Promise<PublishResult> {
  const token = process.env.IG_ACCESS_TOKEN!;
  const ig = process.env.IG_USER_ID!;
  const host = `https://${process.env.IG_API_HOST || "graph.instagram.com"}/${process.env.IG_API_VERSION || "v23.0"}`;
  if (baseUrl().startsWith("http://localhost")) {
    throw new Error("인스타는 카드 이미지를 공개 URL로 가져가요. 배포 후(PUBLIC_BASE_URL 설정) 사용할 수 있어요.");
  }
  const count = Math.max(1, Math.min(post.slides.length || 1, 10));
  const caption = fullText(post, 2200);
  let creationId: string;
  if (count === 1) {
    const c = await postForm(`${host}/${ig}/media`, { image_url: cardUrl(post.id, 0), caption, access_token: token });
    creationId = c.id;
  } else {
    const children: string[] = [];
    for (let i = 0; i < count; i++) {
      const c = await postForm(`${host}/${ig}/media`, { image_url: cardUrl(post.id, i), is_carousel_item: "true", access_token: token });
      children.push(c.id);
    }
    for (const id of children) await waitReady(host, id, token);
    const c = await postForm(`${host}/${ig}/media`, { media_type: "CAROUSEL", children: children.join(","), caption, access_token: token });
    creationId = c.id;
  }
  await waitReady(host, creationId, token);
  const pub = await postForm(`${host}/${ig}/media_publish`, { creation_id: creationId, access_token: token });
  let url = "";
  try {
    const r = await fetch(`${host}/${pub.id}?fields=permalink&access_token=${encodeURIComponent(token)}`);
    url = (await r.json()).permalink || "";
  } catch {}
  return { ok: true, url, message: `인스타에 카드뉴스 ${count}장 발행했어요` };
}

// ───────────── 웹훅 (Make / Zapier / n8n 등) ─────────────
async function sendWebhook(post: Post): Promise<{ ok: boolean; url?: string; error?: string }> {
  const hook = process.env.PUBLISH_WEBHOOK_URL;
  if (!hook) return { ok: false, error: "no webhook" };
  try {
    const r = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "publish",
        platform: post.platform,
        id: post.id,
        title: post.title,
        content: post.content,
        hashtags: post.hashtags,
        full_text: fullText(post),
        slides: post.slides,
        card_images: post.slides.map((_, i) => cardUrl(post.id, i)),
      }),
    });
    if (!r.ok) return { ok: false, error: `웹훅 응답 ${r.status}` };
    const j = await r.json().catch(() => ({}));
    return { ok: true, url: typeof j.url === "string" ? j.url : undefined };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function publish(post: Post): Promise<PublishResult> {
  try {
    if (post.platform === "threads" && process.env.THREADS_ACCESS_TOKEN) {
      const r = await publishThreads(post);
      await sendWebhook(post);
      return r;
    }
    if (post.platform === "instagram" && process.env.IG_ACCESS_TOKEN && process.env.IG_USER_ID) {
      const r = await publishInstagram(post);
      await sendWebhook(post);
      return r;
    }
    // 네이버(글쓰기 API 2020년 종료)·티스토리(Open API 2024년 종료) 또는 토큰 미설정 → 웹훅 또는 수동
    const w = await sendWebhook(post);
    if (w.ok) return { ok: true, url: w.url, message: "자동화 웹훅으로 발행 요청을 보냈어요" };
    return {
      ok: false,
      manual: true,
      message:
        post.platform === "naver" || post.platform === "tistory"
          ? "이 플랫폼은 공식 발행 API가 없어서 대표님이 붙여넣기만 해주시면 돼요. [복사하기] → [글쓰기 열기]"
          : "발행 토큰이 아직 없어요. 설정 가이드대로 토큰을 넣거나, 복사해서 직접 올려 주세요.",
    };
  } catch (e) {
    return { ok: false, message: "발행 실패: " + (e instanceof Error ? e.message : String(e)) };
  }
}
