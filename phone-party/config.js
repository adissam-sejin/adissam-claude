// 실시간 연결 설정 (Supabase Realtime 방송 채널만 사용 — DB 테이블은 쓰지 않아요)
// publishable 키는 브라우저에 공개되도록 만든 키라 여기 적어도 괜찮아요.
// 비워 두면 같은 컴퓨터의 브라우저 탭끼리만 통하는 "연습 모드"로 동작해요.
window.PP_CONFIG = {
  supabaseUrl: 'https://eaibfimzdskdpgvxudgo.supabase.co',
  supabaseKey: 'sb_publishable_q8AcLbXJwTA4E9dyF_90hg_jjW6CPri',
};
