/**
 * 책장 넘기는 소리("촤악")를 그 자리에서 만들어 냅니다. 소리 파일이 따로 필요 없어요.
 *
 * 세 겹으로 이루어집니다.
 *  1) 바스락: 잘게 끊기는 거친 잡음 — 종이가 구겨지며 스치는 소리 (점점 커졌다 사그라듦)
 *  2) 바람: 낮고 부드러운 잡음 — 종이가 공기를 가르는 소리
 *  3) 착: 끝에 짧게 — 종이가 반대쪽에 내려앉는 소리
 */
let ctx: AudioContext | null = null;

type Ctx = BaseAudioContext;

function noiseBuffer(ac: Ctx, seconds: number, crackle: boolean) {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let grain = 1;
  let hold = 0;
  for (let i = 0; i < len; i++) {
    if (crackle && --hold <= 0) {
      // 0.4~2ms 마다 세기가 들쭉날쭉 — 종이 특유의 바스락거림
      hold = Math.floor(ac.sampleRate * (0.0004 + Math.random() * 0.0016));
      grain = Math.pow(Math.random(), 2.2) * 1.6 + 0.08;
    }
    d[i] = (Math.random() * 2 - 1) * grain;
  }
  return buf;
}

/** 소리 한 번을 주어진 오디오 맥락에 그려 넣습니다 (실제 재생·시험 겸용) */
export function scheduleFlip(ac: Ctx, at: number, amount = 0.75) {
  const dur = 0.22 + 0.4 * Math.min(1, Math.max(0.2, amount)); // 0.3 ~ 0.62초
  const out = ac.createGain();
  out.gain.value = 0.55;
  out.connect(ac.destination);

  // 1) 바스락
  const rustle = ac.createBufferSource();
  rustle.buffer = noiseBuffer(ac, dur, true);
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 0.7;
  band.frequency.setValueAtTime(1700, at);
  band.frequency.exponentialRampToValueAtTime(5400, at + dur * 0.55);
  band.frequency.exponentialRampToValueAtTime(2800, at + dur);
  const high = ac.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 650;
  const rg = ac.createGain();
  rg.gain.setValueAtTime(0.0001, at);
  rg.gain.exponentialRampToValueAtTime(0.5, at + dur * 0.12);
  rg.gain.linearRampToValueAtTime(1, at + dur * 0.55);
  rg.gain.exponentialRampToValueAtTime(0.001, at + dur);
  rustle.connect(band).connect(high).connect(rg).connect(out);
  rustle.start(at);
  rustle.stop(at + dur);

  // 2) 바람
  const air = ac.createBufferSource();
  air.buffer = noiseBuffer(ac, dur, false);
  const low = ac.createBiquadFilter();
  low.type = "bandpass";
  low.Q.value = 0.9;
  low.frequency.setValueAtTime(500, at);
  low.frequency.exponentialRampToValueAtTime(1500, at + dur * 0.6);
  low.frequency.exponentialRampToValueAtTime(700, at + dur);
  const ag = ac.createGain();
  ag.gain.setValueAtTime(0.0001, at);
  ag.gain.linearRampToValueAtTime(0.32, at + dur * 0.5);
  ag.gain.exponentialRampToValueAtTime(0.001, at + dur);
  air.connect(low).connect(ag).connect(out);
  air.start(at);
  air.stop(at + dur);

  // 3) 착 — 종이가 내려앉는 순간
  const landAt = at + dur * 0.86;
  const tap = ac.createBufferSource();
  tap.buffer = noiseBuffer(ac, 0.09, false);
  const body = ac.createBiquadFilter();
  body.type = "lowpass";
  body.frequency.value = 1100;
  const tg = ac.createGain();
  tg.gain.setValueAtTime(0.0001, landAt);
  tg.gain.exponentialRampToValueAtTime(0.7, landAt + 0.006);
  tg.gain.exponentialRampToValueAtTime(0.001, landAt + 0.085);
  tap.connect(body).connect(tg).connect(out);
  tap.start(landAt);
  tap.stop(landAt + 0.09);
  return dur + 0.05;
}

/** 넘김 소리 내기. amount(0~1)가 클수록 길고 크게 */
export function playFlip(amount = 0.75) {
  try {
    const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    scheduleFlip(ctx, ctx.currentTime + 0.01, amount);
  } catch {
    /* 소리를 못 내는 환경이면 조용히 넘어감 */
  }
}
