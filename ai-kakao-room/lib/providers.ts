import { Member, ProviderId, Role } from "./types";

/** 화면·서버 공용 AI 회사 정보 (비밀값 없음) */
export interface ProviderMeta {
  id: ProviderId;
  label: string;
  company: string;
  short: string;
  color: string;
  envKey: string;
  /** OpenAI 호환 API 주소 (anthropic 은 전용 SDK) */
  baseURL?: string;
  /** OpenRouter 경유 시 모델 앞에 붙는 회사 접두어 */
  openrouterPrefix?: string;
  /** 모델 목록 API가 없거나 고정 기본값을 쓰는 경우 */
  fixedModels?: string[];
  aliases: string[];
  defaultPersona: string;
  signup: string;
}

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  openai: {
    id: "openai",
    label: "ChatGPT",
    company: "OpenAI",
    short: "GPT",
    color: "#10A37F",
    envKey: "OPENAI_API_KEY",
    baseURL: "https://api.openai.com/v1",
    openrouterPrefix: "openai/",
    aliases: ["gpt", "챗gpt", "챗지피티", "지피티", "chatgpt"],
    defaultPersona: "만능 해결사. 구조적으로 정리하고 실행 가능한 아이디어를 잘 낸다.",
    signup: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    id: "anthropic",
    label: "Claude",
    company: "Anthropic",
    short: "C",
    color: "#D97757",
    envKey: "ANTHROPIC_API_KEY",
    aliases: ["클로드", "claude"],
    defaultPersona: "신중하고 깊이 있는 분석가. 글을 잘 다듬고 빈틈과 위험을 짚는다.",
    signup: "https://console.anthropic.com/settings/keys",
  },
  gemini: {
    id: "gemini",
    label: "Gemini",
    company: "Google",
    short: "G",
    color: "#4285F4",
    envKey: "GEMINI_API_KEY",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    openrouterPrefix: "google/",
    aliases: ["제미나이", "제미니", "gemini"],
    defaultPersona: "트렌드와 데이터에 밝은 리서처. 최신 흐름과 사례를 잘 가져온다.",
    signup: "https://aistudio.google.com/apikey",
  },
  xai: {
    id: "xai",
    label: "Grok",
    company: "xAI",
    short: "X",
    color: "#111111",
    envKey: "XAI_API_KEY",
    baseURL: "https://api.x.ai/v1",
    openrouterPrefix: "x-ai/",
    aliases: ["그록", "grok"],
    defaultPersona: "직설적이고 유머 있는 반골. 남들이 놓친 반대 의견과 위트를 던진다.",
    signup: "https://console.x.ai/",
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    company: "DeepSeek",
    short: "DS",
    color: "#4D6BFE",
    envKey: "DEEPSEEK_API_KEY",
    baseURL: "https://api.deepseek.com",
    openrouterPrefix: "deepseek/",
    fixedModels: ["deepseek-chat", "deepseek-reasoner"],
    aliases: ["딥시크", "deepseek"],
    defaultPersona: "논리와 숫자에 강한 엔지니어. 비용·효율·근거를 따진다.",
    signup: "https://platform.deepseek.com/api_keys",
  },
  perplexity: {
    id: "perplexity",
    label: "Perplexity",
    company: "Perplexity",
    short: "P",
    color: "#20808D",
    envKey: "PERPLEXITY_API_KEY",
    baseURL: "https://api.perplexity.ai",
    openrouterPrefix: "perplexity/",
    fixedModels: ["sonar-pro", "sonar", "sonar-reasoning-pro"],
    aliases: ["퍼플렉시티", "퍼플", "perplexity"],
    defaultPersona: "실시간 웹 검색 담당. 최신 정보와 출처를 확인해서 알려준다.",
    signup: "https://www.perplexity.ai/settings/api",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    company: "OpenRouter (Llama·Qwen·Mistral 등)",
    short: "OR",
    color: "#7C3AED",
    envKey: "OPENROUTER_API_KEY",
    baseURL: "https://openrouter.ai/api/v1",
    aliases: [],
    defaultPersona: "다양한 관점을 가진 새 멤버.",
    signup: "https://openrouter.ai/keys",
  },
};

export const PROVIDER_ORDER: ProviderId[] = ["openai", "anthropic", "gemini", "xai", "deepseek", "perplexity", "openrouter"];

export const DEFAULT_MEMBERS: Member[] = [
  { id: "gpt", name: "ChatGPT", provider: "openai", model: "", persona: PROVIDERS.openai.defaultPersona, active: true },
  { id: "claude", name: "Claude", provider: "anthropic", model: "", persona: PROVIDERS.anthropic.defaultPersona, active: true },
  { id: "gemini", name: "Gemini", provider: "gemini", model: "", persona: PROVIDERS.gemini.defaultPersona, active: true },
  { id: "grok", name: "Grok", provider: "xai", model: "", persona: PROVIDERS.xai.defaultPersona, active: true },
  { id: "deepseek", name: "DeepSeek", provider: "deepseek", model: "", persona: PROVIDERS.deepseek.defaultPersona, active: true },
  { id: "perplexity", name: "Perplexity", provider: "perplexity", model: "", persona: PROVIDERS.perplexity.defaultPersona, active: true },
];

export const DEFAULT_ROLES: Record<Exclude<Role, "publisher">, string> = {
  pm: "claude",
  writer: "gpt",
  reviewer: "gemini",
  designer: "grok",
};

export const ROLE_LABEL: Record<Role, string> = {
  pm: "팀장",
  writer: "작가",
  reviewer: "검수",
  designer: "디자이너",
  publisher: "발행봇",
};

export function membersOf(s: { members?: Member[] }) {
  return s.members && s.members.length ? s.members : DEFAULT_MEMBERS;
}

/** 메시지에서 @멘션된 멤버 찾기 (이름 또는 별칭) */
export function mentionedMembers(text: string, members: Member[]): Member[] {
  const t = text.toLowerCase();
  const found: { m: Member; at: number }[] = [];
  for (const m of members) {
    const keys = [m.name, ...(m.name === PROVIDERS[m.provider].label ? PROVIDERS[m.provider].aliases : [])];
    let best = -1;
    for (const k of keys) {
      const i = t.indexOf("@" + k.toLowerCase());
      if (i >= 0 && (best < 0 || i < best)) best = i;
    }
    if (best >= 0) found.push({ m, at: best });
  }
  return found.sort((a, b) => a.at - b.at).map((x) => x.m);
}
