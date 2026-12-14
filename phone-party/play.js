// 폰 화면: 마이크(입김)·흔들기 세기를 재서 진행 화면으로 보낸다

const $ = (id) => document.getElementById(id);
const SCREENS = ['s-room', 's-connect', 's-join', 's-wait', 's-count', 's-play', 's-result'];
function show(id) { SCREENS.forEach((s) => $(s).classList.toggle('hidden', s !== id)); }

let pid = localStorage.getItem('pp_pid');
if (!pid) { pid = Math.random().toString(36).slice(2, 10); localStorage.setItem('pp_pid', pid); }
let myName = localStorage.getItem('pp_name') || '';
let myTeam = null;
let joined = false; // 이 화면에서 한 번이라도 참가했는지 (센서 허용까지 끝남)
let state = null;
let net = null;
let room = qs('room');

// ---------- 방 번호 ----------
if (!room) {
  show('s-room');
  $('roomGo').onclick = () => {
    const v = $('roomInput').value.trim();
    if (!/^\d{4}$/.test(v)) { $('roomInput').focus(); return; }
    const u = new URL(location.href);
    u.searchParams.set('room', v);
    location.href = u.toString();
  };
} else {
  start();
}

function start() {
  show('s-connect');
  myTeam = sessionStorage.getItem('pp_team_' + room);
  net = createTransport(room, 'player');
  net.onStatus((s) => { $('connInfo').textContent = `방 ${room} · ${s === 'online' || s === 'local' ? '진행 화면 신호 기다리는 중' : '인터넷 연결 확인 중'}`; });
  net.on(onState);
  setTimeout(() => { if (!state) $('connInfo').textContent = `방 ${room} · 진행 화면이 켜져 있는지 확인해 주세요`; }, 6000);
}

// ---------- 상태 받기 ----------
let lastJoinSent = 0;
function onState(m) {
  if (!m || m.t !== 'state') return;
  const prevPhase = state && state.phase;
  state = m;
  const myId = (m.ids || []).find((x) => x.startsWith(pid + ':'));
  const teamOk = myTeam && m.teams.some((t) => t.id === myTeam);

  if (!myId) {
    if (joined && teamOk) {
      // 진행 화면이 새로 고침된 경우: 조용히 다시 참가
      if (Date.now() - lastJoinSent > 2000) sendJoin();
    } else {
      joined = false;
      renderJoin();
      return;
    }
  }
  if (!joined && myId) {
    // 새로 고침 등으로 센서가 꺼진 상태 → 팀 버튼을 다시 눌러 허용받는다
    renderJoin();
    return;
  }
  $('teambar').classList.remove('hidden');
  const t = TEAMS.find((x) => x.id === myTeam);
  $('teambar').style.background = t.color;
  $('teamName').textContent = `${t.emoji} ${t.name}`;
  $('myName').textContent = myName;

  const g = GAMES[m.game];
  if (m.phase === 'lobby') {
    show('s-wait');
    $('nextGame').innerHTML = `<div class="ng-e">${g.emoji}</div><div class="ng-n">다음 게임: ${g.name}</div><div class="ng-h">${g.how.replace('\n', '<br>')}</div>`;
  } else if (m.phase === 'countdown') {
    show('s-count');
    $('countHow').innerHTML = `${g.emoji} ${g.how.replace('\n', '<br>')}`;
    const n = Math.max(1, Math.ceil((m.left - 600) / 1000));
    $('countNum').textContent = m.left > 600 ? n : '시작!';
    if (prevPhase !== 'countdown') { myTotal = 0; buzz(80); }
  } else if (m.phase === 'play') {
    if (prevPhase !== 'play') { buzz([100, 60, 100]); myTotal = prevPhase === 'countdown' ? myTotal : 0; }
    show('s-play');
    $('playHow').innerHTML = g.how.replace('\n', '<br>');
    $('powerEmoji').textContent = g.sensor === 'mic' ? '🌬️' : '📳';
    $('tapBtn').classList.toggle('hidden', !needTap(g.sensor));
    const mine = m.teams.find((x) => x.id === myTeam);
    if (mine) {
      $('teamPct').textContent = mine.r ? `${mine.r}등 완료! 🎉` : Math.floor(mine.p * 100) + '%';
      $('tMeter').style.width = (mine.p * 100) + '%';
      if (mine.r && !finishedBuzz) { finishedBuzz = true; buzz([200, 80, 200, 80, 400]); }
    }
  } else if (m.phase === 'result') {
    show('s-result');
    renderResult(m);
  }
  if (m.phase !== 'play') finishedBuzz = false;
}
let finishedBuzz = false;

function renderJoin() {
  show('s-join');
  $('teambar').classList.add('hidden');
  if (!$('nameInput').value) $('nameInput').value = myName;
  const key = state.teams.map((t) => t.id).join(',');
  if ($('teamBtns').dataset.key !== key) {
    // 팀 구성이 바뀔 때만 버튼을 새로 만든다 (누르는 도중에 버튼이 바뀌지 않도록)
    $('teamBtns').dataset.key = key;
    $('teamBtns').innerHTML = state.teams.map((t) => {
      const info = TEAMS.find((x) => x.id === t.id);
      return `<button class="teambtn" data-t="${t.id}" style="--c:${info.color}">
        <span>${info.emoji} ${info.name}</span><small></small></button>`;
    }).join('');
    $('teamBtns').querySelectorAll('button').forEach((b) => b.onclick = () => chooseTeam(b.dataset.t));
  }
  state.teams.forEach((t) => {
    const b = $('teamBtns').querySelector(`[data-t="${t.id}"] small`);
    if (b) b.textContent = t.n + '명';
  });
}

async function chooseTeam(teamId) {
  const name = $('nameInput').value.trim();
  if (!name) { $('nameInput').focus(); $('nameInput').classList.add('shake'); setTimeout(() => $('nameInput').classList.remove('shake'), 500); return; }
  myName = name; localStorage.setItem('pp_name', name);
  myTeam = teamId; sessionStorage.setItem('pp_team_' + room, teamId);
  // 센서 허용은 버튼을 누른 그 순간에 요청해야 한다 (아이폰 규칙)
  await enableSensors();
  joined = true;
  sendJoin();
  show('s-wait');
}

function sendJoin() {
  lastJoinSent = Date.now();
  net.send({ t: 'join', pid, name: myName, team: myTeam });
}

function renderResult(m) {
  const g = GAMES[m.game];
  const mine = m.teams.find((x) => x.id === myTeam);
  const r = mine ? mine.r : 0;
  $('rankText').textContent = r === 1 ? '🥇 우리 팀 1등!' : r === 2 ? '🥈 우리 팀 2등!' : r === 3 ? '🥉 우리 팀 3등!' : r ? `우리 팀 ${r}등` : '수고하셨어요!';
  $('rankSub').textContent = r === 1 ? '최고예요!! 👏👏👏' : '다음 판엔 역전해 봐요 💪';
  const share = mine && mine.e > 0 ? Math.round((myTotal / mine.e) * 100) : 0;
  $('contrib').innerHTML = `우리 팀 힘의 <b>${clamp(share, 0, 100)}%</b>를 내가 보탰어요`;
  const isMvp = m.mvp && m.mvp.name === myName && m.mvp.team === myTeam;
  $('mvpMe').classList.toggle('hidden', !isMvp);
  $('mvpMe').innerHTML = `🎉 내가 오늘의<br><b>${g.mvp}</b>!`;
}

function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

// ---------- 센서 ----------
let ac = null, analyser = null, freq = null, micOk = false, micFloor = null;
let motionOk = false, motionSeen = false, motionLevel = 0;
let tapLevel = 0, tapEnergy = 0;

async function enableSensors() {
  // 소리 처리기는 누른 순간에 바로 깨워 둔다
  try {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    ac.resume();
  } catch (e) { ac = null; }
  // 움직임 (아이폰은 허용을 따로 받아야 함)
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const p = DeviceMotionEvent.requestPermission();
      const res = await p;
      motionOk = res === 'granted';
    } else {
      motionOk = typeof DeviceMotionEvent !== 'undefined';
    }
  } catch (e) { motionOk = false; }
  if (motionOk) addEventListener('devicemotion', onMotion);

  // 마이크
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    await ac.resume();
    const src = ac.createMediaStreamSource(stream);
    analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.3;
    src.connect(analyser);
    freq = new Uint8Array(analyser.frequencyBinCount);
    micOk = true;
  } catch (e) { micOk = false; }
}

function onMotion(e) {
  motionSeen = true;
  const a = e.acceleration && e.acceleration.x != null ? e.acceleration : null;
  let mag;
  if (a) {
    mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  } else if (e.accelerationIncludingGravity) {
    const g = e.accelerationIncludingGravity;
    mag = Math.abs(Math.hypot(g.x || 0, g.y || 0, g.z || 0) - 9.8);
  } else return;
  const inst = clamp((mag - 2.5) / 16, 0, 1);
  motionLevel = Math.max(motionLevel, inst);
}

function micLevel() {
  if (!micOk) return 0;
  analyser.getByteFrequencyData(freq);
  const binHz = ac.sampleRate / analyser.fftSize;
  const n = Math.max(2, Math.ceil(1200 / binHz));
  let sum = 0;
  for (let i = 1; i < n; i++) sum += freq[i];
  const lvl = sum / (n - 1);
  // 주변 소음 기준선을 천천히 따라간다 (크게 부는 동안엔 따라가지 않음)
  if (micFloor === null) micFloor = lvl;
  if (lvl < micFloor + 25) micFloor = micFloor * 0.98 + lvl * 0.02;
  return clamp((lvl - Math.max(micFloor, 50) - 18) / 70, 0, 1);
}

function needTap(sensor) {
  if (sensor === 'mic') return !micOk;
  return !motionOk || (joinedAt && Date.now() - joinedAt > 2000 && !motionSeen);
}
let joinedAt = 0;

$('tapBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  tapLevel = Math.min(1, tapLevel + 0.35);
  tapEnergy += 0.07;
  $('tapBtn').classList.remove('hit'); void $('tapBtn').offsetWidth; $('tapBtn').classList.add('hit');
});

// ---------- 측정 루프 ----------
let level = 0;
let acc = 0;
let myTotal = 0;
let lastSend = 0;
let lastBeat = 0;
let lastT = performance.now();
const RING = 2 * Math.PI * 86;

setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.2, (now - lastT) / 1000);
  lastT = now;
  if (!joined || !state) return;
  if (!joinedAt) joinedAt = Date.now();
  const g = GAMES[state.game];
  let inst = g.sensor === 'mic' ? micLevel() : motionLevel;
  motionLevel *= 0.7;
  tapLevel *= 0.85;
  if (needTap(g.sensor)) inst = Math.max(inst, tapLevel);
  level = Math.max(inst, level * 0.8);

  if (state.phase === 'lobby') $('pMeter').style.width = (level * 100) + '%';

  if (state.phase === 'play') {
    const sensed = needTap(g.sensor) ? 0 : inst * dt;
    acc += sensed + tapEnergy;
    tapEnergy = 0;
    $('ring').style.strokeDashoffset = (RING * (1 - level)).toFixed(1);
    $('power').style.transform = `scale(${1 + level * 0.12})`;
  } else {
    acc = 0; tapEnergy = 0;
  }

  const t = Date.now();
  if (state.phase === 'play' && t - lastSend > 300 && acc > 0.002) {
    lastSend = t; lastBeat = t;
    net.send({ t: 'e', pid, a: +acc.toFixed(3) });
    myTotal += acc;
    acc = 0;
  } else if (t - lastBeat > 4000) {
    lastBeat = t;
    net.send({ t: 'hb', pid });
  }
}, 50);

document.getElementById('ring').style.strokeDasharray = RING.toFixed(1);
