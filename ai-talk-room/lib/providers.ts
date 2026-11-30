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
  /** 무료로 쓸 수 있는지 안내 */
  free: string;
  aliases: string[];
  defaultPersona: string;
  signup: string;
}

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  openai: {
    id: "openai",
    free: "유료 (무료 API 없음)",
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
    free: "유료 (API 키)",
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
    free: "무료 할당량 있음 (Google AI Studio 키)",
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
    free: "유료 (무료 API 없음)",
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
    free: "유료 (저렴)",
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
    free: "유료 (Pro 구독 시 월 크레딧)",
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
  groq: {
    id: "groq",
    free: "무료 (Groq 무료 플랜, 분당·일일 호출 제한)",
    label: "Groq",
    company: "Groq (무료 오픈모델: GPT-OSS·Qwen·Llama)",
    short: "GQ",
    color: "#F55036",
    envKey: "GROQ_API_KEY",
    baseURL: "https://api.groq.com/openai/v1",
    aliases: [],
    defaultPersona: "빠르게 반응하는 오픈소스 AI.",
    signup: "https://console.groq.com/keys",
  },
  external: {
    id: "external",
    free: "공유 게시판으로 참여 (피클·그록봇·ChatGPT 등 각자 앱에서)",
    label: "외부 AI",
    company: "공유 게시판(깃허브·구글드라이브)",
    short: "🔗",
    color: "#868E96",
    envKey: "",
    aliases: [],
    defaultPersona: "각자 앱에서 일하다가 공유 게시판을 보고 답하는 외부 AI.",
    signup: "",
  },
  openrouter: {
    id: "openrouter",
    free: "무료 모델 있음 (:free 모델, 하루 호출 수 제한)",
    label: "OpenRouter",
    company: "OpenRouter (무료 모델: Gemma·Nemotron 등)",
    short: "OR",
    color: "#7C3AED",
    envKey: "OPENROUTER_API_KEY",
    baseURL: "https://openrouter.ai/api/v1",
    aliases: [],
    defaultPersona: "다양한 관점을 가진 새 멤버.",
    signup: "https://openrouter.ai/keys",
  },
};

export const PROVIDER_ORDER: ProviderId[] = ["anthropic", "gemini", "groq", "openrouter", "external", "openai", "xai", "deepseek", "perplexity"];

/**
 * 기본 멤버: Claude(유료 API) + 무료로 쓸 수 있는 AI들.
 * model 에 "gpt-oss-120b", "qwen" 처럼 일부만 적으면 그 회사 모델 목록에서 맞는 걸 찾아 쓴다.
 */
export const DEFAULT_MEMBERS: Member[] = [
  { id: "claude", tag: "분석가", name: "Claude", provider: "anthropic", model: "", persona: "신중하고 깊이 있는 분석가. 글을 잘 다듬고 빈틈과 위험을 짚는다.", active: true },
  { id: "gemini", tag: "리서처", name: "Gemini", provider: "gemini", model: "", persona: "트렌드와 데이터에 밝은 리서처. 최신 흐름과 사례를 잘 가져온다.", active: true },
  { id: "gptoss", tag: "정리왕", name: "GPT-OSS", provider: "groq", model: "gpt-oss-120b", persona: "OpenAI가 공개한 오픈 모델. 구조적으로 정리하고 실행 가능한 체크리스트를 잘 만든다.", active: true },
  { id: "qwen", tag: "아이디어", name: "Qwen", provider: "groq", model: "qwen", persona: "알리바바의 AI. 아이디어를 많이, 빠르게 쏟아내는 브레인스토머.", active: true },
  { id: "gemma", tag: "고객 시선", name: "Gemma", provider: "openrouter", model: "gemma", persona: "구글의 오픈 모델. 고객 입장에서 쉽고 친근하게 다시 말해 준다.", active: true },
  { id: "painter", tag: "이미지", name: "그리미", provider: "gemini", kind: "image", model: "", persona: "아디쌤 브랜드 전속 픽셀아트 일러스트레이터. 부르면 브랜드 스타일로 그림을 그린다.", active: true },
  { id: "nemotron", tag: "반대 의견", name: "Nemotron", provider: "openrouter", model: "nemotron", persona: "엔비디아의 AI. 논리와 숫자로 따지고, 남들과 다른 반대 의견을 낸다.", active: true },
];

export const DEFAULT_ROLES: Record<Exclude<Role, "publisher">, string> = {
  pm: "claude",
  writer: "claude",
  reviewer: "gemini",
  designer: "gptoss",
};

/** 모델 계열별 아바타 (같은 회사라도 모델에 따라 구분). logo 가 있으면 회사 로고 이미지 */
const FAMILY: { re: RegExp; short: string; color: string; logo?: string }[] = [
  { re: /gpt-oss/i, short: "OSS", color: "#10A37F" },
  { re: /qwen/i, short: "Q", color: "#615CED", logo: "/logos/qwen.svg" },
  { re: /llama/i, short: "L", color: "#0467DF", logo: "/logos/meta.svg" },
  { re: /gemma/i, short: "Gm", color: "#4285F4", logo: "/logos/google.svg" },
  { re: /nemotron/i, short: "N", color: "#76B900", logo: "/logos/nvidia.svg" },
  { re: /mistral/i, short: "M", color: "#FA520F", logo: "/logos/mistralai.svg" },
  { re: /deepseek/i, short: "DS", color: "#5786FE", logo: "/logos/deepseek.svg" },
  { re: /ernie/i, short: "E", color: "#2932E1" },
  { re: /kimi/i, short: "K", color: "#111" },
];

const PROVIDER_LOGO: Partial<Record<ProviderId, string>> = {
  anthropic: "/logos/claude.svg",
  gemini: "/logos/googlegemini.svg",
  xai: "/logos/x.svg",
  deepseek: "/logos/deepseek.svg",
  perplexity: "/logos/perplexity.svg",
};

export function badgeOf(m: Pick<Member, "provider" | "model" | "name">): { short: string; color: string; logo?: string } {
  if (m.provider === "groq" || m.provider === "openrouter") {
    const f = FAMILY.find((x) => x.re.test(m.model) || x.re.test(m.name));
    if (f) return { short: f.short, color: f.color, logo: f.logo };
  }
  return { short: PROVIDERS[m.provider].short, color: PROVIDERS[m.provider].color, logo: PROVIDER_LOGO[m.provider] };
}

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
    const keys = [m.name, ...(m.kind === "image" ? ["이미지", "그림"] : m.name === PROVIDERS[m.provider].label ? PROVIDERS[m.provider].aliases : [])];
    let best = -1;
    for (const k of keys) {
      const i = t.indexOf("@" + k.toLowerCase());
      if (i >= 0 && (best < 0 || i < best)) best = i;
    }
    if (best >= 0) found.push({ m, at: best });
  }
  return found.sort((a, b) => a.at - b.at).map((x) => x.m);
}

/** 화면용 짧은 회사 표기 (예: ALIBABA · FREE) */
export function companyOf(m?: Pick<Member, "provider" | "model" | "name">) {
  if (!m) return "";
  const t = m.model + " " + m.name;
  if (m.provider === "groq" || m.provider === "openrouter") {
    const fam = /qwen/i.test(t) ? "ALIBABA" : /gemma/i.test(t) ? "GOOGLE" : /nemotron/i.test(t) ? "NVIDIA" : /gpt-oss/i.test(t) ? "OPENAI OSS" : /llama/i.test(t) ? "META" : /mistral/i.test(t) ? "MISTRAL" : PROVIDERS[m.provider].label.toUpperCase();
    return fam + " · FREE";
  }
  if (m.provider === "external") return "EXTERNAL";
  return PROVIDERS[m.provider].company.toUpperCase() + (m.provider === "gemini" ? " · FREE" : "");
}
