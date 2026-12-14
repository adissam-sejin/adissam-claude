// 진행 화면: 참가자를 모으고, 폰에서 오는 힘을 팀별로 합쳐 큰 화면에 보여준다

const $ = (id) => document.getElementById(id);

const room = qs('room') || sessionStorage.getItem('pp_room') || String(1000 + Math.floor(Math.random() * 9000));
sessionStorage.setItem('pp_room', room);
$('roomCode').textContent = room;

const net = createTransport(room, 'host');

let phase = 'lobby'; // lobby | countdown | play | result
let game = 'candle';
let teamCount = 4;
const players = new Map(); // pid -> { name, team, lastSeen, energy, bot, skill }
let teamState = {}; // teamId -> { members, energy, progress, wind, windAcc, finishAt, rank, order, lastLit }
let countdownEnd = 0;
let playStart = 0;
let playEndAt = 0;
let resultInfo = null;

const ACTIVE_MS = 15000;
const CANDLES = 8;

function teamsInUse() { return TEAMS.slice(0, teamCount); }
function isActive(p) { return p.bot || Date.now() - p.lastSeen < ACTIVE_MS; }
function membersOf(teamId) { return [...players.values()].filter((p) => p.team === teamId && isActive(p)); }

// ---------- 연결 상태 ----------
net.onStatus((s) => {
  const el = $('conn');
  el.className = 'conn ' + s;
  el.querySelector('span').textContent = { online: '연결됨', local: '연습 모드(이 컴퓨터만)', offline: '연결 끊김', connecting: '연결 중' }[s] || s;
});

// ---------- QR ----------
function joinUrl() {
  const u = new URL('play.html', location.href);
  u.search = '';
  u.searchParams.set('room', room);
  if (net.mode === 'local') u.searchParams.set('local', '1');
  return u.toString();
}
function drawQR() {
  const url = joinUrl();
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  $('joinUrl').textContent = url.replace(/^https?:\/\//, '');
}
drawQR();

// ---------- 메시지 받기 ----------
net.on((m) => {
  if (!m || !m.pid) return;
  const now = Date.now();
  if (m.t === 'join') {
    if (!teamsInUse().some((t) => t.id === m.team)) return;
    const prev = players.get(m.pid);
    players.set(m.pid, {
      name: String(m.name || '참가자').slice(0, 10),
      team: m.team,
      lastSeen: now,
      energy: prev && prev.team === m.team ? prev.energy : 0,
    });
    renderLobby();
    broadcast();
    return;
  }
  const p = players.get(m.pid);
  if (!p) return;
  p.lastSeen = now;
  if (m.t === 'e' && phase === 'play') addEnergy(p, Number(m.a) || 0);
});

function addEnergy(p, a) {
  const ts = teamState[p.team];
  if (!ts || ts.finishAt) return;
  const amt = clamp(a, 0, 0.6); // 한 번에 보낼 수 있는 힘의 상한 (0.3초 분량 + 여유)
  p.energy += amt;
  ts.energy += amt;
  ts.windAcc += amt;
}

// ---------- 상태 방송 ----------
function snapshot() {
  const teams = (phase === 'lobby' ? teamsInUse() : teamsInUse().filter((t) => teamState[t.id]))
    .map((t) => {
      const ts = teamState[t.id];
      return {
        id: t.id,
        n: ts && phase !== 'lobby' ? ts.members : membersOf(t.id).length,
        p: ts && phase !== 'lobby' ? +ts.progress.toFixed(3) : 0,
        r: ts && phase !== 'lobby' ? ts.rank || 0 : 0,
        e: ts && phase !== 'lobby' ? +ts.energy.toFixed(2) : 0,
      };
    });
  let left = 0;
  if (phase === 'countdown') left = countdownEnd - Date.now();
  if (phase === 'play') left = playStart + GAME_TIME_LIMIT * 1000 - Date.now();
  return {
    t: 'state', phase, game, tc: teamCount, teams, left,
    ids: [...players.entries()].filter(([, p]) => !p.bot).map(([id, p]) => id + ':' + p.team),
    mvp: phase === 'result' && resultInfo ? resultInfo.mvp : null,
  };
}
function broadcast() { net.send(snapshot()); }
let lastBroadcast = 0;

// ---------- 대기실 ----------
function renderGamePick() {
  $('gamePick').innerHTML = Object.entries(GAMES).map(([id, g]) => `
    <button class="game-card ${id === game ? 'on' : ''}" data-g="${id}">
      <span class="ge">${g.emoji}</span>
      <span class="gn">${g.name}</span>
      <span class="gs">${g.sensor === 'mic' ? '🎤 폰에 대고 후~' : '📳 폰을 마구 흔들기'}</span>
    </button>`).join('');
  $('gamePick').querySelectorAll('button').forEach((b) => b.onclick = () => { game = b.dataset.g; renderGamePick(); broadcast(); });
  $('teamSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.n === teamCount));
}
$('teamSeg').querySelectorAll('button').forEach((b) => b.onclick = () => {
  teamCount = +b.dataset.n;
  // 없어진 팀 사람들은 폰에서 팀을 다시 고르게 된다
  for (const [id, p] of players) if (!teamsInUse().some((t) => t.id === p.team)) players.delete(id);
  renderGamePick(); renderLobby(); broadcast();
});

function renderLobby() {
  const list = teamsInUse();
  let total = 0;
  $('roster').style.gridTemplateColumns = `repeat(${list.length}, 1fr)`;
  $('roster').innerHTML = list.map((t) => {
    const ms = [...players.values()].filter((p) => p.team === t.id);
    total += ms.filter(isActive).length;
    return `<div class="team-col" style="--c:${t.color}">
      <div class="team-head"><span>${t.emoji} ${t.name}</span><b>${ms.filter(isActive).length}</b></div>
      <div class="chips">${ms.map((p) => `<span class="chip ${isActive(p) ? '' : 'off'}">${p.bot ? '🤖 ' : ''}${escapeHtml(p.name)}</span>`).join('') || '<span class="empty">아직 없어요</span>'}</div>
    </div>`;
  }).join('');
  $('playerCount').textContent = `참가자 ${total}명`;
  $('startBtn').disabled = total === 0;
}

$('botBtn').onclick = () => {
  unlockAudio();
  const names = ['철수', '영희', '민수', '지영', '현우', '수진', '동현', '미영', '성호', '은지', '태식', '정숙'];
  teamsInUse().forEach((t) => {
    for (let i = 0; i < 2; i++) {
      const id = 'bot-' + Math.random().toString(36).slice(2, 7);
      players.set(id, { name: names[Math.floor(Math.random() * names.length)], team: t.id, lastSeen: Date.now(), energy: 0, bot: true, skill: 0.45 + Math.random() * 0.45 });
    }
  });
  renderLobby(); broadcast();
};
$('clearBtn').onclick = () => { players.clear(); renderLobby(); broadcast(); };

// ---------- 화면 전환 ----------
function show(id) {
  ['lobby', 'stage', 'result'].forEach((s) => $(s).classList.toggle('hidden', s !== id));
}

function startGame(g) {
  unlockAudio();
  if (g) game = g;
  teamState = {};
  for (const p of players.values()) p.energy = 0;
  teamsInUse().forEach((t) => {
    const n = membersOf(t.id).length;
    if (!n) return;
    teamState[t.id] = { members: n, energy: 0, progress: 0, wind: 0, windAcc: 0, finishAt: 0, rank: 0, order: shuffle([...Array(CANDLES).keys()]), lastLit: CANDLES };
  });
  if (!Object.keys(teamState).length) return;
  buildArena();
  show('stage');
  phase = 'countdown';
  countdownEnd = Date.now() + 3600;
  $('countdown').classList.remove('hidden');
  lastCount = null;
  broadcast();
}
$('startBtn').onclick = () => startGame();
$('againBtn').onclick = () => startGame();
$('otherBtn').onclick = () => startGame(game === 'candle' ? 'balloon' : 'candle');
$('lobbyBtn').onclick = () => { phase = 'lobby'; teamState = {}; show('lobby'); renderGamePick(); renderLobby(); broadcast(); };

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- 경기장 그리기 ----------
const laneEls = {};
function buildArena() {
  const g = GAMES[game];
  $('stageTitle').textContent = `${g.emoji} ${g.name}`;
  $('stageHow').textContent = g.how.replace('\n', ' ');
  const ids = Object.keys(teamState);
  $('arena').style.gridTemplateColumns = `repeat(${ids.length}, 1fr)`;
  $('arena').innerHTML = ids.map((id) => {
    const t = TEAMS.find((x) => x.id === id);
    return `<div class="lane" id="lane-${id}" style="--c:${t.color}">
      <div class="lane-head"><span>${t.emoji} ${t.name}</span><span class="mem">👤 ${teamState[id].members}</span></div>
      <div class="lane-art">${game === 'candle' ? cakeSVG(t) : balloonSVG(t)}</div>
      <div class="bar"><i></i></div>
      <div class="pct">0%</div>
      <div class="badge hidden"></div>
    </div>`;
  }).join('');
  ids.forEach((id) => {
    const el = $('lane-' + id);
    laneEls[id] = {
      el, bar: el.querySelector('.bar i'), pct: el.querySelector('.pct'), badge: el.querySelector('.badge'),
      flames: [...el.querySelectorAll('.flame')], smokes: [...el.querySelectorAll('.smoke')],
      balloon: el.querySelector('.balloon'), string: el.querySelector('.string'), burst: el.querySelector('.burst'),
    };
  });
}

function cakeSVG(t) {
  let candles = '';
  for (let i = 0; i < CANDLES; i++) {
    const x = 62 + i * 25;
    const y = 132 + (i % 2 ? 8 : -2);
    const stripe = i % 2 ? '#fff' : '#FFE9A8';
    candles += `
      <g transform="translate(${x},${y})">
        <rect x="-5" y="-46" width="10" height="46" rx="3" fill="${stripe}"/>
        <path d="M-5,-38 L5,-44 M-5,-26 L5,-32 M-5,-14 L5,-20" stroke="${t.color}" stroke-width="3" opacity=".75"/>
        <line x1="0" y1="-46" x2="0" y2="-52" stroke="#333" stroke-width="2"/>
        <g class="flame" transform="translate(0,-52)">
          <circle r="16" cy="-12" fill="url(#glow)"/>
          <path d="M0,-30 C11,-15 10,-2 0,2 C-10,-2 -11,-15 0,-30Z" fill="url(#fire)"/>
          <path d="M0,-16 C5,-9 4,-2 0,0 C-4,-2 -5,-9 0,-16Z" fill="#FFF6C9"/>
        </g>
        <path class="smoke" d="M0,-56 C-8,-66 8,-74 0,-84 C-8,-94 6,-100 0,-110" stroke="#ccc" stroke-width="4" fill="none" stroke-linecap="round" opacity="0"/>
      </g>`;
  }
  return `<svg viewBox="0 0 300 270" class="art">
    <defs>
      <radialGradient id="glow"><stop offset="0" stop-color="#FFD36B" stop-opacity=".8"/><stop offset="1" stop-color="#FFB13B" stop-opacity="0"/></radialGradient>
      <linearGradient id="fire" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF6A00"/><stop offset=".6" stop-color="#FFB300"/><stop offset="1" stop-color="#FFE45C"/></linearGradient>
    </defs>
    <ellipse cx="150" cy="250" rx="138" ry="16" fill="#00000040"/>
    <ellipse cx="150" cy="243" rx="132" ry="15" fill="#EEE6D8"/>
    <path d="M40,150 L40,232 Q150,258 260,232 L260,150 Z" fill="#F7E7C6"/>
    <path d="M40,190 Q150,214 260,190 L260,200 Q150,224 40,200Z" fill="${t.color}" opacity=".85"/>
    <ellipse cx="150" cy="150" rx="110" ry="24" fill="#FFF8EC"/>
    <path d="M40,150 Q40,170 52,172 Q60,160 66,176 Q76,186 82,170 Q96,180 108,174 Q118,190 126,174 Q140,182 150,176 Q162,190 172,174 Q184,182 194,172 Q204,188 214,172 Q226,178 236,168 Q246,182 252,168 Q260,166 260,150 Q150,186 40,150Z" fill="${t.color}"/>
    ${candles}
  </svg>`;
}

function balloonSVG(t) {
  return `<svg viewBox="0 0 300 340" class="art">
    <path class="string" d="M150,300 Q140,320 150,340" stroke="#ddd" stroke-width="2.5" fill="none"/>
    <g class="balloon" transform="translate(150,300) scale(.35)">
      <path d="M0,-200 C62,-200 86,-145 86,-105 C86,-50 36,-12 0,0 C-36,-12 -86,-50 -86,-105 C-86,-145 -62,-200 0,-200Z" fill="${t.color}"/>
      <ellipse cx="-34" cy="-150" rx="16" ry="30" fill="#fff" opacity=".35" transform="rotate(-25 -34 -150)"/>
      <path d="M-9,12 L9,12 L0,0Z" fill="${t.color}"/>
    </g>
    <g transform="translate(150,170)"><g class="burst hidden">
      <polygon points="0,-120 26,-40 110,-60 46,0 110,60 26,40 0,120 -26,40 -110,60 -46,0 -110,-60 -26,-40" fill="${t.color}"/>
      <text y="22" text-anchor="middle" font-size="64" font-weight="900" fill="#fff" stroke="#2B2A2A" stroke-width="3" paint-order="stroke">펑!</text>
    </g></g>
  </svg>`;
}

// ---------- 게임 진행 ----------
let lastFrame = performance.now();
let lastCount = null;
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  if (phase === 'countdown') {
    const left = countdownEnd - Date.now();
    const n = left > 600 ? Math.ceil((left - 600) / 1000) : 0;
    if (n !== lastCount) {
      lastCount = n;
      $('countNum').textContent = n > 0 ? n : '시작!';
      $('countNum').classList.remove('pop'); void $('countNum').offsetWidth; $('countNum').classList.add('pop');
      beep(n > 0 ? 660 : 990, n > 0 ? 0.15 : 0.35);
    }
    if (left <= 0) {
      phase = 'play';
      playStart = Date.now();
      $('countdown').classList.add('hidden');
      broadcast();
    }
  }

  if (phase === 'play') {
    const g = GAMES[game];
    // 가상 참가자
    for (const p of players.values()) {
      if (!p.bot || !teamState[p.team]) continue;
      const burst = Math.random() < 0.08 ? 0.3 : 0;
      addEnergy(p, clamp(p.skill * (0.55 + Math.random() * 0.5) + burst, 0, 1) * dt);
    }
    let allDone = true;
    let totalWind = 0;
    for (const [id, ts] of Object.entries(teamState)) {
      const rate = ts.windAcc / dt;
      ts.windAcc = 0;
      ts.wind = ts.wind * 0.93 + rate * 0.07;
      const windN = clamp(ts.wind / ts.members, 0, 1.2);
      totalWind += windN;
      if (!ts.finishAt) {
        ts.progress = clamp(ts.energy / (g.target * ts.members), 0, 1);
        if (ts.progress >= 1) {
          ts.finishAt = Date.now();
          ts.rank = Object.values(teamState).filter((x) => x.finishAt).length;
          onTeamFinish(id, ts);
        } else allDone = false;
      }
      drawLane(id, ts, windN);
    }
    setWind(game === 'candle' ? totalWind / Object.keys(teamState).length : 0);
    const left = playStart + GAME_TIME_LIMIT * 1000 - Date.now();
    $('timer').textContent = Math.max(0, Math.ceil(left / 1000));
    $('timer').classList.toggle('hurry', left < 10000);
    if ((allDone || left <= 0) && !playEndAt) playEndAt = Date.now() + 1800;
    if (playEndAt && Date.now() > playEndAt) finishGame();
  } else {
    setWind(0);
  }

  const interval = phase === 'lobby' ? 1500 : phase === 'result' ? 1000 : 300;
  if (Date.now() - lastBroadcast > interval) {
    lastBroadcast = Date.now();
    broadcast();
    if (phase === 'lobby') renderLobby();
  }
  drawConfetti(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function drawLane(id, ts, windN) {
  const L = laneEls[id];
  if (!L) return;
  const p = ts.progress;
  L.bar.style.width = (p * 100).toFixed(1) + '%';
  L.pct.textContent = Math.floor(p * 100) + '%';
  const t = performance.now() / 1000;

  if (game === 'candle') {
    const blown = Math.min(CANDLES, Math.floor(p * CANDLES + 1e-6));
    const lit = CANDLES - blown;
    if (lit < ts.lastLit) {
      for (let k = CANDLES - ts.lastLit; k < blown; k++) {
        const idx = ts.order[k];
        L.smokes[idx].classList.remove('puff'); void L.smokes[idx].getBBox(); L.smokes[idx].classList.add('puff');
      }
      puff();
      ts.lastLit = lit;
    }
    const frac = p * CANDLES - blown;
    ts.order.forEach((idx, k) => {
      const f = L.flames[idx];
      if (k < blown) { f.style.opacity = 0; return; }
      f.style.opacity = 1;
      const flick = Math.sin(t * 13 + idx * 1.7) * 0.06;
      const bend = windN * 26 + Math.sin(t * 20 + idx) * windN * 8;
      let sy = 1 + flick - windN * 0.25;
      let sx = 1 - flick;
      if (k === blown) { sy *= 1 - frac * 0.75; sx *= 1 - frac * 0.4; }
      f.setAttribute('transform', `translate(0,-52) skewX(${-bend}) scale(${sx.toFixed(3)},${sy.toFixed(3)})`);
    });
  } else {
    if (ts.finishAt) return;
    const s = 0.35 + p * 0.85;
    const wob = Math.sin(t * 24) * windN * 6;
    const squash = 1 + Math.sin(t * 30) * windN * 0.05;
    L.balloon.setAttribute('transform', `translate(150,300) rotate(${wob.toFixed(2)}) scale(${(s * squash).toFixed(3)},${(s / squash).toFixed(3)})`);
    // 터지기 직전엔 떨린다
    if (p > 0.85) L.el.querySelector('.art').style.transform = `translate(${(Math.random() - 0.5) * 6 * p}px, ${(Math.random() - 0.5) * 6 * p}px)`;
  }
}

function onTeamFinish(id, ts) {
  const L = laneEls[id];
  const secs = ((ts.finishAt - playStart) / 1000).toFixed(1);
  L.badge.textContent = `${['', '🥇 1등', '🥈 2등', '🥉 3등', '4등'][ts.rank]} · ${secs}초`;
  L.badge.classList.remove('hidden');
  L.el.classList.add('done');
  const t = TEAMS.find((x) => x.id === id);
  if (game === 'balloon') {
    L.balloon.style.display = 'none';
    L.string.style.display = 'none';
    L.el.querySelector('.art').style.transform = '';
    L.burst.classList.remove('hidden');
    popSound();
  } else {
    chime();
  }
  const r = L.el.getBoundingClientRect();
  confettiBurst(r.left + r.width / 2, r.top + r.height * 0.4, t.color, ts.rank === 1 ? 140 : 60);
  broadcast();
}

function finishGame() {
  playEndAt = 0;
  // 못 끝낸 팀은 진행률 순서로
  const rest = Object.entries(teamState).filter(([, ts]) => !ts.finishAt).sort((a, b) => b[1].progress - a[1].progress);
  let r = Object.values(teamState).filter((ts) => ts.finishAt).length;
  rest.forEach(([, ts]) => { ts.rank = ++r; });
  let mvp = null;
  for (const p of players.values()) {
    if (teamState[p.team] && (!mvp || p.energy > mvp.energy)) mvp = p;
  }
  resultInfo = { mvp: mvp && mvp.energy > 0 ? { name: mvp.name, team: mvp.team } : null };
  phase = 'result';
  renderResult();
  show('result');
  fanfare();
  confettiBurst(innerWidth / 2, innerHeight * 0.3, '#FFC531', 220);
  broadcast();
}

function renderResult() {
  const g = GAMES[game];
  const ranked = Object.entries(teamState).sort((a, b) => a[1].rank - b[1].rank);
  const win = TEAMS.find((t) => t.id === ranked[0][0]);
  $('resultTitle').innerHTML = `🏆 <span style="color:${win.color}">${win.emoji} ${win.name}</span> 우승!`;
  const heights = [100, 74, 56, 42];
  const orderIdx = ranked.length >= 3 ? [1, 0, 2, 3] : ranked.length === 2 ? [0, 1] : [0];
  $('podium').innerHTML = orderIdx.filter((i) => ranked[i]).map((i) => {
    const [id, ts] = ranked[i];
    const t = TEAMS.find((x) => x.id === id);
    const time = ts.finishAt ? ((ts.finishAt - playStart) / 1000).toFixed(1) + '초' : Math.floor(ts.progress * 100) + '%';
    return `<div class="pod" style="--c:${t.color}">
      <div class="pod-name">${t.emoji} ${t.name}</div>
      <div class="pod-time">${time}</div>
      <div class="pod-block" style="height:${heights[i]}%"><span>${['🥇', '🥈', '🥉', '4'][i]}</span></div>
    </div>`;
  }).join('');
  const m = resultInfo.mvp;
  $('mvp').innerHTML = m ? `${g.sensor === 'mic' ? '🌬️' : '💪'} 오늘의 ${g.mvp}: <b>${escapeHtml(m.name)}</b> <span style="color:${TEAMS.find((t) => t.id === m.team).color}">(${TEAMS.find((t) => t.id === m.team).name})</span>` : '';
}

// ---------- 소리 ----------
let actx = null;
let windGain = null;
function unlockAudio() {
  if (actx) { actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = actx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    windGain = actx.createGain(); windGain.gain.value = 0;
    src.connect(bp).connect(windGain).connect(actx.destination);
    src.start();
    window.__noise = buf;
  } catch (e) { actx = null; }
}
document.addEventListener('pointerdown', unlockAudio, { once: true });

function setWind(v) { if (windGain) windGain.gain.setTargetAtTime(clamp(v, 0, 1) * 0.25, actx.currentTime, 0.1); }
function beep(f, d, type = 'sine', vol = 0.25, when = 0) {
  if (!actx) return;
  const o = actx.createOscillator(); const g = actx.createGain();
  o.type = type; o.frequency.value = f;
  const t0 = actx.currentTime + when;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + d + 0.05);
}
function noise(d, freq, vol) {
  if (!actx || !window.__noise) return;
  const s = actx.createBufferSource(); s.buffer = window.__noise;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = actx.createGain(); const t0 = actx.currentTime;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  s.connect(f).connect(g).connect(actx.destination); s.start(t0, Math.random()); s.stop(t0 + d + 0.05);
}
function puff() { noise(0.25, 1200, 0.35); }
function popSound() { noise(0.35, 4000, 0.9); beep(90, 0.25, 'sine', 0.6); }
function chime() { [880, 1108, 1320].forEach((f, i) => beep(f, 0.4, 'triangle', 0.2, i * 0.08)); }
function fanfare() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => beep(f, i === 5 ? 0.8 : 0.22, 'square', 0.12, i * 0.14)); }

// ---------- 꽃가루 ----------
const cv = $('confetti');
const cx = cv.getContext('2d');
let bits = [];
function resize() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
addEventListener('resize', resize); resize();
function confettiBurst(x, y, color, n) {
  const palette = [color, '#FFC531', '#FF4D5E', '#3D8BFF', '#2DC26B', '#fff'];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2; const sp = 200 + Math.random() * 600;
    bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 400, r: Math.random() * 6, vr: (Math.random() - 0.5) * 12, w: 6 + Math.random() * 8, h: 4 + Math.random() * 6, c: palette[i % palette.length], life: 3 + Math.random() * 1.5 });
  }
}
function drawConfetti(dt) {
  if (!bits.length) return;
  const k = devicePixelRatio;
  cx.clearRect(0, 0, cv.width, cv.height);
  bits = bits.filter((b) => (b.life -= dt) > 0 && b.y < innerHeight + 40);
  for (const b of bits) {
    b.vy += 900 * dt; b.vx *= 0.99; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    cx.save(); cx.translate(b.x * k, b.y * k); cx.rotate(b.r);
    cx.globalAlpha = Math.min(1, b.life);
    cx.fillStyle = b.c; cx.fillRect(-b.w * k / 2, -b.h * k / 2, b.w * k, b.h * k); cx.restore();
  }
  if (!bits.length) cx.clearRect(0, 0, cv.width, cv.height);
}

renderGamePick();
renderLobby();
