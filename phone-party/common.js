// 진행 화면(host)과 폰 화면(play)이 같이 쓰는 설정과 통신

const TEAMS = [
  { id: 'r', name: '딸기팀', emoji: '🍓', color: '#FF4D5E' },
  { id: 'b', name: '블루베리팀', emoji: '🫐', color: '#3D8BFF' },
  { id: 'y', name: '레몬팀', emoji: '🍋', color: '#FFC531' },
  { id: 'g', name: '클로버팀', emoji: '🍀', color: '#2DC26B' },
];

const GAMES = {
  candle: {
    name: '촛불 끄기',
    emoji: '🎂',
    sensor: 'mic',
    how: '폰 아래쪽 마이크에 대고\n후~ 세게 부세요!',
    short: '후~ 불어서 촛불 끄기',
    target: 9, // 한 사람이 쉬지 않고 최대로 불 때 걸리는 초 (팀 인원수만큼 곱해져 공평하게)
    mvp: '폐활량 왕',
  },
  balloon: {
    name: '풍선 터뜨리기',
    emoji: '🎈',
    sensor: 'motion',
    how: '폰을 꽉 쥐고\n마구 흔드세요!',
    short: '흔들어서 풍선 터뜨리기',
    target: 10,
    mvp: '흔들기 왕',
  },
};

const GAME_TIME_LIMIT = 60; // 초

function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

function isLocalMode() {
  const cfg = window.PP_CONFIG || {};
  return new URLSearchParams(location.search).has('local') || !cfg.supabaseUrl || !window.supabase;
}

// 통신: host는 IN 채널을 듣고 OUT 채널로 말한다. 폰은 그 반대.
// 폰끼리는 서로의 메시지를 받지 않아서 인원이 많아도 가볍다.
function createTransport(room, role) {
  const inName = `pp-${room}-in`;
  const outName = `pp-${room}-out`;
  const listenName = role === 'host' ? inName : outName;
  const speakName = role === 'host' ? outName : inName;
  const handlers = [];
  const statusHandlers = [];
  const emit = (m) => handlers.forEach((h) => h(m));
  const setStatus = (s) => statusHandlers.forEach((h) => h(s));

  if (isLocalMode()) {
    const listen = new BroadcastChannel(listenName);
    const speak = new BroadcastChannel(speakName);
    listen.onmessage = (e) => emit(e.data);
    setTimeout(() => setStatus('local'), 0);
    return {
      mode: 'local',
      send: (m) => speak.postMessage(m),
      on: (h) => handlers.push(h),
      onStatus: (h) => { statusHandlers.push(h); h('local'); },
    };
  }

  const cfg = window.PP_CONFIG;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    realtime: { params: { eventsPerSecond: 30 } },
  });
  let status = 'connecting';
  const listen = sb.channel(listenName, { config: { broadcast: { self: false } } });
  listen.on('broadcast', { event: 'm' }, ({ payload }) => emit(payload));
  listen.subscribe((s) => {
    status = s === 'SUBSCRIBED' ? 'online' : s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? 'offline' : 'connecting';
    setStatus(status);
  });

  let speak;
  let send;
  if (role === 'host') {
    // host는 자주 말하니까 웹소켓으로 구독해서 보낸다
    speak = sb.channel(speakName, { config: { broadcast: { self: false } } });
    speak.subscribe();
    send = (m) => speak.send({ type: 'broadcast', event: 'm', payload: m });
  } else {
    // 폰은 IN 채널을 구독하지 않고(남의 메시지를 안 받도록) HTTP로 보낸다
    speak = sb.channel(speakName);
    send = (m) => {
      try {
        if (typeof speak.httpSend === 'function') return speak.httpSend('m', m).catch(() => {});
        return speak.send({ type: 'broadcast', event: 'm', payload: m });
      } catch (e) { /* 연결 흔들림은 다음 전송에서 복구 */ }
    };
  }
  return {
    mode: 'online',
    send,
    on: (h) => handlers.push(h),
    onStatus: (h) => { statusHandlers.push(h); h(status); },
  };
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
