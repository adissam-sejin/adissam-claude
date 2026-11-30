/**
 * 이 배포가 쓰는 Supabase 프로젝트 (공개해도 되는 값만).
 * 공개 키로는 표를 직접 못 읽고, DB 함수 akr_api 가 입장 비밀번호 토큰을 확인한 뒤에만 읽고 쓴다.
 */
export const SUPABASE_URL = process.env.SUPABASE_URL || "https://eaibfimzdskdpgvxudgo.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_q8AcLbXJwTA4E9dyF_90hg_jjW6CPri";
