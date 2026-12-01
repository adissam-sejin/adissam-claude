export const AUTH_COOKIE = "ebk_admin";

/** 비밀번호를 그대로 쿠키·DB에 넣지 않도록 해시해서 씁니다 */
export async function passwordToken(pw: string) {
  const data = new TextEncoder().encode("ebook-library:" + pw);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
