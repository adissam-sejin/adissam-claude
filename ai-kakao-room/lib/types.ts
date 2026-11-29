export type Platform = "naver" | "tistory" | "instagram" | "threads";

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

export type Sender = "ceo" | "pm" | "writer" | "reviewer" | "designer" | "publisher" | "system";

export interface Message {
  id: string;
  sender: Sender;
  text: string;
  kind: "text" | "draft" | "review" | "design" | "approval" | "published";
  post_id: string | null;
  /** 대표 메시지 처리 상태: pending → processing → done */
  state: "pending" | "processing" | "done" | null;
  created_at: string;
}

export interface Settings {
  brand_name: string;
  brand_desc: string;
  target: string;
  tone: string;
  banned_words: string;
  kakao_access_token?: string;
  kakao_refresh_token?: string;
  kakao_expires_at?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  brand_name: "우리 브랜드",
  brand_desc: "브랜드 소개를 설정에서 입력해 주세요.",
  target: "20~40대 직장인",
  tone: "친근하고 신뢰감 있는 말투, 과장 없이 구체적으로",
  banned_words: "",
};

export const PLATFORM_LABEL: Record<Platform, string> = {
  naver: "네이버",
  tistory: "티스토리",
  instagram: "인스타",
  threads: "스레드",
};

export const PLATFORM_EMOJI: Record<Platform, string> = {
  naver: "🟢",
  tistory: "🟠",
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
