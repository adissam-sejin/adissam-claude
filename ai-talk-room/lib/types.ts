export type Platform = "naver" | "youtube" | "instagram" | "threads";

/**
 * 내부 상태 → 화면 표시
 *  planning / drafting / writing / reviewing / checking / designing / painting  → 검수중
 *  pending_approval → 승인대기   approved / publishing → 승인완료   published → 발행완료
 *  (writing / checking / painting / publishing 은 에이전트가 작업을 "잡은" 상태)
 */
export type PostStatus =
  | "drafting"
  | "writing"
  | "reviewing"
  | "checking"
  | "designing"
  | "painting"
  | "pending_approval"
  | "approved"
  | "publishing"
  | "published";

export interface Slide {
  heading: string;
  body: string;
}

export interface Post {
  id: string;
  platform: Platform;
  status: PostStatus;
  title: string;
  brief: string;
  content: string;
  hashtags: string[];
  slides: Slide[];
  review_score: number | null;
  review_notes: string;
  revision_note: string;
  revision_count: number;
  publish_error: string;
  published_url: string;
  created_at: string;
  updated_at: string;
}

/** "ceo" | "system" | 멤버 AI의 id (예: "gpt", "claude") */
export type Sender = string;

/** 콘텐츠 작업에서 AI가 맡는 역할 */
export type Role = "pm" | "writer" | "reviewer" | "designer" | "publisher";

export type ProviderId = "openai" | "anthropic" | "gemini" | "xai" | "deepseek" | "perplexity" | "groq" | "openrouter" | "external";

/** 단톡방에 초대된 AI */
export interface Member {
  id: string;
  name: string;
  provider: ProviderId;
  /** 비우면 그 회사의 최신 모델을 자동 선택 */
  model: string;
  persona: string;
  /** 사무실 명찰 (예: 아이디어, 반대 의견) */
  tag?: string;
  /** chat: 대화하는 AI, image: 부르면 그림을 그리는 AI */
  kind?: "chat" | "image";
  active: boolean;
}

export type RoomMode = "free" | "debate" | "brainstorm" | "work";

export interface Message {
  id: string;
  sender: Sender;
  text: string;
  /** text: 대화, task: 대표의 콘텐츠 제작 지시, continue/stop: 대화 제어 */
  kind: "text" | "task" | "continue" | "stop" | "draft" | "review" | "design" | "approval" | "published" | "image";
  /** 콘텐츠 작업 중 이 AI가 맡은 역할(대화 메시지는 null) */
  role?: Role | null;
  post_id: string | null;
  /** 대표 메시지 처리 상태: pending → processing → done */
  state: "pending" | "processing" | "done" | null;
  /** 공유 게시판(깃허브/드라이브)에서 들어온 메시지면 그 출처 */
  source?: "github" | "drive" | "mcp" | null;
  /** 이미지 메시지면 akr_images 의 id */
  media?: string | null;
  created_at: string;
}

/** 공유 게시판 동기화 상태 */
export interface BridgeState {
  github_issue?: number;
  github_pushed_until?: string;
  github_last_comment?: number;
  drive_pushed_until?: string;
  last_sync?: string;
  last_error?: string;
}

export interface Settings {
  brand_name: string;
  brand_desc: string;
  target: string;
  tone: string;
  banned_words: string;
  /** 이미지 담당 AI가 매번 따르는 비주얼 스타일 가이드 */
  brand_style?: string;
  members?: Member[];
  roles?: Partial<Record<Role, string>>;
  max_turns?: number;
  bridge?: BridgeState;
  /** 앱 화면에서 저장한 API 키들 (화면에는 절대 다시 내려보내지 않음) */
  api_keys?: Record<string, string>;
  room_mode?: RoomMode;
  kakao_access_token?: string;
  kakao_refresh_token?: string;
  kakao_expires_at?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  brand_name: "아디쌤",
  brand_desc: "26년차 디자이너이자 AI 강사 아디쌤. 디자이너·크리에이터·1인 사업자에게 AI 활용법을 쉽고 실전적으로 가르치는 강의와 무료특강을 운영한다.",
  target: "AI를 일에 쓰고 싶은 디자이너·크리에이터·1인 사업자",
  tone: "친근하고 신뢰감 있는 말투, 과장 없이 구체적으로",
  banned_words: "",
  brand_style: `아디쌤 브랜드 비주얼 가이드
- 무드: 세련되면서 귀여운 픽셀아트(도트) 감성. '아디쌤 AI 오피스' 세계관 — 작은 픽셀 캐릭터와 AI들이 아늑한 사무실에서 일하는 장면
- 색: 차콜 #2B2A2A(외곽선·어두운 면), 레드 #E1251A(핵심 포인트 1곳), 크림 #F4F1EA(배경), 앰버 #FFBF00(강조), 그린 #7CC691(식물·소품), 우드 #C98B4F(바닥·가구). 이 팔레트 밖의 색은 최소화
- 형태: 두꺼운 검은 외곽선, 오른쪽 아래로 떨어지는 단단한 오프셋 그림자, 둥근 모서리, 넉넉한 여백, 정돈된 구도
- 그림체: 16비트 픽셀아트, 평면 채색. 사진 질감·3D 렌더·과한 그라데이션·네온 금지
- 글자: 이미지 안에 글자를 넣지 않는다(글자는 앱이 따로 얹음). 꼭 필요하면 아주 짧은 영문 대문자만
- 피할 것: 실존 인물 사진, 타사 로고·캐릭터, 어둡고 무서운 분위기, 복잡한 배경`,
};

export const PLATFORM_LABEL: Record<Platform, string> = {
  naver: "네이버",
  youtube: "유튜브",
  instagram: "인스타",
  threads: "스레드",
};

/** 플랫폼 로고 (public/logos) */
export const PLATFORM_LOGO: Record<Platform, string> = {
  naver: "/logos/naver.svg",
  youtube: "/logos/youtube.svg",
  instagram: "/logos/instagram.svg",
  threads: "/logos/threads.svg",
};

export const PLATFORM_EMOJI: Record<Platform, string> = {
  naver: "🟢",
  youtube: "🔴",
  instagram: "🟣",
  threads: "⚫",
};

export type StatusGroup = "reviewing" | "pending" | "approved" | "published";

export function statusGroup(s: PostStatus): StatusGroup {
  if (s === "pending_approval") return "pending";
  if (s === "approved" || s === "publishing") return "approved";
  if (s === "published") return "published";
  return "reviewing";
}

export const STATUS_SUB_LABEL: Record<PostStatus, string> = {
  drafting: "작성 대기",
  writing: "작성중",
  reviewing: "검수 대기",
  checking: "검수중",
  designing: "디자인 대기",
  painting: "디자인중",
  pending_approval: "승인대기",
  approved: "승인완료",
  publishing: "발행중",
  published: "발행완료",
};
