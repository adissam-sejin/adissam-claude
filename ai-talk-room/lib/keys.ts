/**
 * 비밀 키 읽기: Vercel 환경변수가 있으면 그걸, 없으면 앱 설정 화면에서 저장한 값(DB)을 쓴다.
 * (요청이 시작될 때 lib/ctx.ts 가 DB 값을 불러와 넣어 둔다)
 */
let runtime: Record<string, string> = {};

export function setRuntimeKeys(keys: Record<string, string> | undefined) {
  runtime = { ...(keys ?? {}) };
}

export function secret(name: string): string | undefined {
  return process.env[name] || runtime[name] || undefined;
}

/** 앱 화면에서 넣을 수 있는 키 이름 */
export const EDITABLE_KEYS = [
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
  "XAI_API_KEY",
  "DEEPSEEK_API_KEY",
  "PERPLEXITY_API_KEY",
  "GITHUB_TOKEN",
  "GITHUB_REPO",
] as const;
