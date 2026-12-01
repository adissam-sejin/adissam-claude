/** 책장(라이브러리) */
export interface Library {
  id: string;
  name: string;
  description: string;
  /** true 면 방문자에게 안 보임 */
  hidden: boolean;
  sort: number;
  created_at: string;
}

/** 책장에 표지를 보여줄 때 쓰는 책 정보 (페이지 목록은 빠짐) */
export interface BookSummary {
  id: string;
  library_id: string | null;
  title: string;
  author: string;
  description: string;
  /** 표지 그림 경로 */
  cover: string;
  /** 첫 페이지 크기(px) — 책 비율 계산용 */
  page_w: number;
  page_h: number;
  page_count: number;
  /** true 면 책장에는 안 보이고 링크로만 열림 */
  hidden: boolean;
  /** 공개 범위: 0 이면 전체 공개, 1 이상이면 처음 그만큼만 보여줌(미리보기) */
  preview_pages: number;
  /** 구매·문의 등 바깥 링크 (없으면 빈 글자) */
  link_url: string;
  sort: number;
  created_at: string;
  updated_at: string;
}

/** 책 한 권 (페이지 그림 경로 포함). 미리보기 책은 공개된 쪽까지만 들어 있고, page_count 는 전체 쪽수 */
export interface BookDetail extends BookSummary {
  pages: string[];
  thumbs: string[];
}

export interface SiteSettings {
  site_name: string;
  tagline: string;
}
export const DEFAULT_SETTINGS: SiteSettings = {
  site_name: "아디쌤 책방",
  tagline: "넘겨 보는 온라인 책장",
};

export interface SiteState {
  settings: SiteSettings;
  libraries: Library[];
  books: BookSummary[];
  has_password: boolean;
}

/** 업로드 방법 안내 (관리자 화면이 받아서 파일을 올림) */
export type UploadTarget =
  | { mode: "file" }
  | { mode: "supabase"; url: string; key: string; bucket: string };

/** 책 파일 경로 규칙: books/<책 id>/<파일명> */
export const PATH_RE = /^books\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/;
