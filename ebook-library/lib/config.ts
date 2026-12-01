/**
 * 이 배포가 쓰는 Supabase 프로젝트 (공개해도 되는 값만).
 * 공개 키로는 표를 직접 못 읽고, DB 함수 ebk_api 가 관리자 비밀번호 토큰을 확인한 뒤에만 고칩니다.
 * 비워 두면 "임시 저장 모드"(서버의 파일)로 동작합니다. 지금은 message-tree 프로젝트(ebk_ 표)를 씁니다.
 */
export const SUPABASE_URL = process.env.SUPABASE_URL || "https://eaibfimzdskdpgvxudgo.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_q8AcLbXJwTA4E9dyF_90hg_jjW6CPri";
/** 책 페이지 그림을 담는 Supabase Storage 버킷 (공개 읽기) */
export const BUCKET = "ebooks";
/** 1 이면 Supabase 설정이 있어도 파일 저장으로 실행 (내 컴퓨터에서 시험용) */
export const FORCE_FILE_STORE = process.env.EBK_FILE_STORE === "1";
