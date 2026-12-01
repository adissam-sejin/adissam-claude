"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { playFlip } from "@/lib/sound";
import { BookDetail } from "@/lib/types";

/**
 * 책 넘겨보기.
 * - 넓은 화면: 두 쪽 펼침(첫 장은 표지 한 장), 좁은 화면: 한 쪽씩
 * - 넘기기: 화살표 버튼 · 키보드 ← → · 책 양쪽 누르기 · 손가락/마우스로 끌기
 * - 넘어가는 장은 세로로 잘게 나눈 띠(STRIPS)를 조금씩 꺾어서 종이가 휘는 것처럼 보이게 합니다.
 *
 * "펼침(spread)" = 화면에 한 번에 보이는 쪽 묶음. 두 쪽 보기에서 0번 펼침은 [빈칸, 표지],
 * 그다음부터 [왼쪽 홀수 번째, 오른쪽 짝수 번째] 순서입니다.
 */
type Mode = "auto" | "single" | "double";
/** 넘기는 중인 장: lo 펼침과 hi 펼침 사이. dir 은 가는 방향(1 = 다음, -1 = 이전) */
type Flip = { lo: number; hi: number; dir: 1 | -1 };
type Pair = [number | null, number | null];

/** 넘어가는 장을 몇 개의 띠로 나눌지 (많을수록 부드럽게 휨) */
const STRIPS = 12;
/** 바깥쪽 가장자리가 책등 쪽보다 얼마나 먼저 움직이는지 (클수록 많이 휨) */
const LAG = 0.55;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const smooth = (x: number) => x * x * (3 - 2 * x);

function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const I = {
  back: "M15 5l-7 7 7 7",
  prev: "M15 4l-8 8 8 8",
  next: "M9 4l8 8-8 8",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  one: "M7 3h10v18H7z",
  two: "M3 5h9v14H3zM12 5h9v14h-9z",
  zoomIn: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M8 11h6M11 8v6",
  zoomOut: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M8 11h6",
  share: "M12 3v12M8 7l4-4 4 4M5 12v8h14v-8",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  unfull: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  close: "M6 6l12 12M18 6L6 18",
  soundOn: "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12",
  soundOff: "M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6",
};

export default function Reader({
  book,
  base,
  back,
  startPage = 1,
}: {
  book: BookDetail;
  base: string;
  back: { href: string; label: string };
  startPage?: number;
}) {
  const real = book.pages.length;
  /** 미리보기 책이면 마지막에 "여기까지" 안내 쪽을 한 장 붙입니다 */
  const limited = book.page_count > real;
  const n = real + (limited ? 1 : 0);
  const ratio = book.page_w > 0 && book.page_h > 0 ? book.page_w / book.page_h : 0.707;

  const [page, setPage] = useState(() => clamp(startPage - 1, 0, n - 1));
  const [flip, setFlip] = useState<Flip | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [mode, setMode] = useState<Mode>("auto");
  const [zoom, setZoom] = useState(false);
  const [thumbs, setThumbs] = useState(false);
  const [toast, setToast] = useState("");
  const [isFull, setIsFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  const [sound, setSound] = useState(true);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const zoomerRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLDivElement>(null);
  const pageEls = useRef(new Map<number, HTMLDivElement>());
  const stripEls = useRef<(HTMLDivElement | null)[]>([]);

  // ── 크기 계산 ──
  const padX = box.w >= 820 ? 76 : 10;
  const padY = box.w >= 820 ? 20 : 10;
  const availW = Math.max(0, box.w - padX * 2);
  const availH = Math.max(0, box.h - padY * 2);
  const w1 = Math.min(availW, availH * ratio); // 한 쪽 보기일 때 쪽 너비
  const w2 = Math.min(availW / 2, availH * ratio); // 두 쪽 보기일 때 쪽 너비
  const double = n > 1 && (mode === "double" || (mode === "auto" && w2 >= w1 * 0.6));
  // 띠 너비가 정수가 되도록 쪽 너비를 STRIPS 의 배수로 맞춥니다 (띠 사이에 틈이 안 보이게)
  const sw = Math.floor((double ? w2 : w1) / STRIPS);
  const pw = sw * STRIPS;
  const ph = Math.floor(pw / ratio);
  const bookW = double ? pw * 2 : pw;

  // ── 펼침 계산 ──
  const count = double ? Math.floor(n / 2) + 1 : n;
  const pair = (s: number): Pair => {
    if (!double) return [null, s];
    const l = 2 * s - 1;
    const r = 2 * s;
    return [l >= 0 && l < n ? l : null, r < n ? r : null];
  };
  const spreadOf = (p: number) => (double ? Math.floor((p + 1) / 2) : p);
  const anchor = (s: number) => (double ? clamp(2 * s - 1, 0, n - 1) : s);
  const cur = spreadOf(page);
  /** 표지·뒤표지처럼 한 장만 보일 때 가운데로 오도록 책을 옮기는 양(쪽 너비 단위) */
  const shift = (s: number) => {
    if (!double) return 0;
    const [l, r] = pair(s);
    return l === null ? -0.5 : r === null ? 0.5 : 0;
  };

  // 애니메이션 쪽에서 항상 최신 값을 보도록
  const live = useRef({ cur, count, double, pw, bookW, ph, box, pair, shift, anchor, zoom, sound });
  live.current = { cur, count, double, pw, bookW, ph, box, pair, shift, anchor, zoom, sound };
  const flipRef = useRef<Flip | null>(null);
  /** 넘김 진행도: 0 = lo 펼침이 보임, 1 = hi 펼침이 보임 */
  const tRef = useRef(0);
  const raf = useRef(0);
  const pan = useRef({ x: 0, y: 0 });

  /** 진행도에 맞춰 넘어가는 장의 휘어짐·그림자·책 위치를 화면에 반영 */
  const paint = useCallback(() => {
    const el = bookRef.current;
    if (!el) return;
    const L = live.current;
    const f = flipRef.current;
    const t = f ? tRef.current : 0;
    const off = f ? L.shift(f.lo) + (L.shift(f.hi) - L.shift(f.lo)) * t : L.shift(L.cur);
    el.style.transform = `translateX(${off * L.pw}px)`;
    el.style.setProperty("--t", String(t));

    // 넘어가는 장: 바깥쪽 띠부터 먼저 들리고, 책등 쪽이 뒤따라오며 눕습니다
    const angles: number[] = [];
    for (let k = 0; k < STRIPS; k++) {
      const u = clamp(t * (1 + LAG) - LAG * (1 - k / (STRIPS - 1)), 0, 1);
      angles.push(-180 * smooth(u));
    }
    // 비스듬할수록 어둡게 (종이에 빛이 덜 닿는 느낌). 띠의 양 끝 값을 이어서 줄무늬가 지지 않게 합니다
    const dark = (a: number) => (0.34 * Math.sin((-a * Math.PI) / 180)).toFixed(3);
    for (let k = 0; k < STRIPS; k++) {
      const s = stripEls.current[k];
      if (!s) continue;
      s.style.transform = `rotateY(${(angles[k] - (k ? angles[k - 1] : 0)).toFixed(3)}deg)`;
      s.style.setProperty("--d0", dark(k ? (angles[k - 1] + angles[k]) / 2 : angles[0]));
      s.style.setProperty("--d1", dark(k < STRIPS - 1 ? (angles[k] + angles[k + 1]) / 2 : angles[k]));
    }
    const leaf = leafRef.current;
    if (leaf) leaf.style.opacity = L.double || t < 0.55 ? "1" : String(clamp(1 - (t - 0.55) / 0.4, 0, 1));

    // 넘어가는 장의 원래 쪽은, 띠가 거의 평평할 때만 잠깐 보여 깜빡임을 막습니다
    const front = f ? L.pair(f.lo)[1] : null;
    const backSide = f && L.double ? L.pair(f.hi)[0] : null;
    pageEls.current.forEach((pg, i) => {
      const hide = (i === front && t >= 0.02) || (i === backSide && t <= 0.98);
      const v = hide ? "hidden" : "";
      if (pg.style.visibility !== v) pg.style.visibility = v;
    });
    const z = zoomerRef.current;
    if (z) z.style.transform = L.zoom ? `translate(${pan.current.x}px, ${pan.current.y}px) scale(2)` : "";
  }, []);
  useLayoutEffect(paint);

  const finish = useCallback((f: Flip, arrived: boolean) => {
    cancelAnimationFrame(raf.current);
    flipRef.current = null;
    setFlip(null);
    if (arrived) {
      const s = f.dir === 1 ? f.hi : f.lo;
      live.current.cur = s;
      setPage(live.current.anchor(s));
    }
  }, []);

  const run = useCallback(
    (f: Flip, target: 0 | 1, ms: number, ease: (x: number) => number, arrived: boolean) => {
      cancelAnimationFrame(raf.current);
      const from = tRef.current;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
        tRef.current = from + (target - from) * ease(k);
        paint();
        if (k < 1) raf.current = requestAnimationFrame(step);
        else finish(f, arrived);
      };
      raf.current = requestAnimationFrame(step);
    },
    [paint, finish],
  );

  /** 넘기는 중이면 바로 끝까지 넘긴 것으로 치고 정리 */
  const settle = useCallback(() => {
    const f = flipRef.current;
    if (f) finish(f, true);
  }, [finish]);

  const turnTo = useCallback(
    (target: number, animate = true) => {
      settle();
      const L = live.current;
      const s = clamp(target, 0, L.count - 1);
      const c = L.cur;
      if (s === c) return;
      const still = !animate || L.pw === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (still) {
        live.current.cur = s;
        setPage(L.anchor(s));
        return;
      }
      const f: Flip = { lo: Math.min(c, s), hi: Math.max(c, s), dir: s > c ? 1 : -1 };
      flipRef.current = f;
      tRef.current = f.dir === 1 ? 0 : 1;
      setFlip(f);
      if (L.sound) playFlip(0.78);
      run(f, f.dir === 1 ? 1 : 0, 780, easeInOut, true);
    },
    [run, settle],
  );
  const next = useCallback(() => turnTo(live.current.cur + 1), [turnTo]);
  const prev = useCallback(() => turnTo(live.current.cur - 1), [turnTo]);

  // ── 화면 크기 따라가기 ──
  useLayoutEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 한 쪽/두 쪽 보기가 바뀌면 넘기던 장은 정리
  useEffect(() => {
    const f = flipRef.current;
    if (f) finish(f, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [double]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // 주소에 쪽 번호를 남겨서, 링크를 복사하면 보던 곳이 열리도록
  useEffect(() => {
    const url = new URL(window.location.href);
    if (page > 0) url.searchParams.set("p", String(page + 1));
    else url.searchParams.delete("p");
    window.history.replaceState(window.history.state, "", url);
  }, [page]);

  // 소리 켜기/끄기는 기억해 둡니다
  useEffect(() => {
    try {
      if (window.localStorage.getItem("ebk:sound") === "off") setSound(false);
    } catch {}
  }, []);
  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    try {
      window.localStorage.setItem("ebk:sound", on ? "on" : "off");
    } catch {}
    if (on) playFlip(0.5);
  };

  // ── 키보드 ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "Escape") {
        setThumbs(false);
        setZoom(false);
        return;
      }
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((tag === "BUTTON" || tag === "A") && (e.key === " " || e.key === "Enter")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        prev();
      } else if (e.key === "Home") turnTo(0);
      else if (e.key === "End") turnTo(live.current.count - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, turnTo]);

  // ── 전체 화면 ──
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const on = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  // ── 확대 ──
  useEffect(() => {
    pan.current = { x: 0, y: 0 };
    paint();
  }, [zoom, paint]);

  // ── 끌어서 넘기기 / 눌러서 넘기기 / 확대 중에는 끌어서 이동 ──
  const drag = useRef<{ x0: number; y0: number; px: number; py: number; moved: boolean; f: Flip | null; lx: number; lt: number; v: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("a, button")) return; // 안내 쪽의 버튼·링크는 그대로 눌리게
    settle();
    drag.current = { x0: e.clientX, y0: e.clientY, px: pan.current.x, py: pan.current.y, moved: false, f: null, lx: e.clientX, lt: e.timeStamp, v: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const L = live.current;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (L.zoom) {
      if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
      const mx = Math.max(0, (L.bookW * 2 - L.box.w) / 2 + 40);
      const my = Math.max(0, (L.ph * 2 - L.box.h) / 2 + 40);
      pan.current = { x: clamp(d.px + dx, -mx, mx), y: clamp(d.py + dy, -my, my) };
      paint();
      return;
    }
    if (!d.moved) {
      if (Math.abs(dx) < 8) return;
      d.moved = true;
      const s = L.cur + (dx < 0 ? 1 : -1);
      if (s >= 0 && s < L.count) {
        d.f = { lo: Math.min(L.cur, s), hi: Math.max(L.cur, s), dir: dx < 0 ? 1 : -1 };
        flipRef.current = d.f;
        tRef.current = d.f.dir === 1 ? 0 : 1;
        setFlip(d.f);
      }
    }
    if (d.f) {
      const range = L.double ? L.pw * 1.5 : L.pw * 0.85;
      const k = clamp((d.f.dir === 1 ? -dx : dx) / range, 0, 1);
      tRef.current = d.f.dir === 1 ? k : 1 - k;
      paint();
    }
    const dt = e.timeStamp - d.lt;
    if (dt > 0) d.v = (e.clientX - d.lx) / dt;
    d.lx = e.clientX;
    d.lt = e.timeStamp;
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const L = live.current;
    if (!d.moved) {
      if (L.zoom) return;
      // 누른 곳이 왼쪽이면 이전, 오른쪽이면 다음
      const r = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      if (x < (L.double ? 0.5 : 0.3)) prev();
      else next();
      return;
    }
    const f = d.f;
    if (!f) return;
    const k = f.dir === 1 ? tRef.current : 1 - tRef.current; // 가려는 쪽으로 얼마나 넘겼나
    const flick = (f.dir === 1 ? -d.v : d.v) > 0.35;
    const go = k > 0.3 || flick;
    const left = go ? 1 - k : k;
    if (go && L.sound) playFlip(0.45 + 0.35 * left);
    run(f, go === (f.dir === 1) ? 1 : 0, 160 + 460 * left, easeOut, go);
  };
  const onCancel = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.f) run(d.f, d.f.dir === 1 ? 0 : 1, 200, easeOut, false);
  };

  // ── 공유 ──
  const say = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2200);
  };
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: book.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      say("링크를 복사했어요");
    } catch {
      /* 공유 창을 닫았을 때 */
    }
  };

  /** 쪽 하나의 내용: 그림, 또는 미리보기가 끝났다는 안내 */
  const face = (i: number) =>
    i < real ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={base + book.pages[i]} alt={`${i + 1}쪽`} draggable={false} decoding="async" />
    ) : (
      <div className="pg-end">
        <small>미리보기</small>
        <b>미리보기는 여기까지예요</b>
        <p>
          전체 {book.page_count}쪽 가운데 {real}쪽까지 볼 수 있습니다.
        </p>
        {book.link_url ? (
          <a className="pg-end-btn" href={book.link_url} target="_blank" rel="noopener noreferrer">
            책 더 알아보기
          </a>
        ) : null}
        <Link className="pg-end-link" href={back.href}>
          책 소개로 돌아가기
        </Link>
      </div>
    );

  // ── 어떤 쪽을 어디에 그릴지 ──
  const shown = flip ? [pair(flip.lo)[0], pair(flip.hi)[1]] : pair(cur); // 가만히 놓인 쪽
  const frontIdx = flip ? pair(flip.lo)[1] : null; // 넘어가는 장의 앞면
  const backIdx = flip && double ? pair(flip.hi)[0] : null; // 넘어가는 장의 뒷면
  const turning = [frontIdx, backIdx];
  const involved = [...shown, ...turning].filter((v): v is number => v !== null);
  // 가까운 쪽은 보이지 않게 미리 받아 둡니다 (넘길 때 바로 보이도록)
  const mount = new Set<number>(involved);
  for (let i = Math.max(0, anchor(cur) - 2); i <= Math.min(n - 1, anchor(cur) + 4); i++) mount.add(i);
  const visible = pair(cur).filter((v): v is number => v !== null);
  const nums = visible.filter((v) => v < real).map((v) => v + 1);
  const label = nums.length === 2 ? `${nums[0]}–${nums[1]}` : nums.length === 1 ? `${nums[0]}` : "끝";
  const hasLeftPage = shown[0] !== null && double;
  const hasRightPage = shown[1] !== null;

  /** 넘어가는 장을 이루는 띠들. 띠 안에 다음 띠가 들어 있어서, 조금씩 꺾으면 종이처럼 휩니다 */
  const strip = (k: number): React.ReactNode =>
    k >= STRIPS ? null : (
      <div
        className="strip"
        style={{ left: k === 0 ? 0 : sw, width: sw }}
        ref={(el) => {
          stripEls.current[k] = el;
        }}
      >
        <div className="sf front">
          <div className="sf-in" style={{ width: pw, left: -k * sw }}>
            {frontIdx !== null && face(frontIdx)}
          </div>
        </div>
        <div className="sf back">
          <div className="sf-in" style={{ width: pw, left: -(pw - (k + 1) * sw) }}>
            {backIdx !== null && face(backIdx)}
          </div>
        </div>
        {strip(k + 1)}
      </div>
    );

  return (
    <div className={`reader${zoom ? " zoomed" : ""}`}>
      <header className="r-top">
        <Link className="r-back" href={back.href}>
          <Icon d={I.back} />
          <span>{back.label}</span>
        </Link>
        <h1 className="r-title">
          {book.title}
          {book.author ? <small>{book.author}</small> : null}
        </h1>
        <div className="r-tools">
          {n > 1 && (
            <button type="button" className="r-btn wide-only" onClick={() => setMode(double ? "single" : "double")} title={double ? "한 쪽씩 보기" : "두 쪽 펼쳐 보기"} aria-label={double ? "한 쪽씩 보기" : "두 쪽 펼쳐 보기"}>
              <Icon d={double ? I.one : I.two} />
            </button>
          )}
          <button type="button" className="r-btn" onClick={toggleSound} title={sound ? "넘김 소리 끄기" : "넘김 소리 켜기"} aria-label={sound ? "넘김 소리 끄기" : "넘김 소리 켜기"}>
            <Icon d={sound ? I.soundOn : I.soundOff} />
          </button>
          <button type="button" className="r-btn" onClick={() => setZoom((z) => !z)} title={zoom ? "원래 크기" : "크게 보기"} aria-label={zoom ? "원래 크기" : "크게 보기"} aria-pressed={zoom}>
            <Icon d={zoom ? I.zoomOut : I.zoomIn} />
          </button>
          <button type="button" className="r-btn" onClick={() => setThumbs(true)} title="쪽 목록" aria-label="쪽 목록">
            <Icon d={I.grid} />
          </button>
          <button type="button" className="r-btn" onClick={share} title="링크 공유" aria-label="링크 공유">
            <Icon d={I.share} />
          </button>
          {canFull && (
            <button type="button" className="r-btn wide-only" onClick={toggleFull} title={isFull ? "전체 화면 끝내기" : "전체 화면"} aria-label={isFull ? "전체 화면 끝내기" : "전체 화면"}>
              <Icon d={isFull ? I.unfull : I.full} />
            </button>
          )}
        </div>
      </header>

      <div className="r-stage">
        <div className="r-surface" ref={surfaceRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
          <div className="r-zoomer" ref={zoomerRef}>
            <div
              ref={bookRef}
              className={`r-book ${double ? "double" : "single"}${flip ? " flipping" : ""}`}
              style={{ width: bookW, height: ph, perspective: Math.max(2000, ph * 5), visibility: pw ? "visible" : "hidden" }}
            >
              {hasLeftPage && <i className="r-shadow L" />}
              {hasRightPage && <i className="r-shadow R" />}
              {[...mount].sort((a, b) => a - b).map((i) => {
                const side = !double || i % 2 === 0 ? "R" : "L";
                const cls = turning.includes(i) ? " show turn" : shown.includes(i) ? " show" : "";
                return (
                  <div
                    key={i}
                    className={`pg ${side}${cls}`}
                    ref={(el) => {
                      if (el) pageEls.current.set(i, el);
                      else pageEls.current.delete(i);
                    }}
                  >
                    {face(i)}
                    <i className="pg-gutter" />
                    <i className="pg-shade" />
                  </div>
                );
              })}
              {flip && (
                <div className="leaf" ref={leafRef}>
                  {strip(0)}
                </div>
              )}
            </div>
          </div>
        </div>
        <button type="button" className="r-arrow prev" onClick={prev} disabled={cur <= 0 && !flip} aria-label="이전 쪽">
          <Icon d={I.prev} size={26} />
        </button>
        <button type="button" className="r-arrow next" onClick={next} disabled={cur >= count - 1 && !flip} aria-label="다음 쪽">
          <Icon d={I.next} size={26} />
        </button>
      </div>

      <footer className="r-bottom">
        <input
          className="r-slider"
          type="range"
          min={0}
          max={Math.max(1, count - 1)}
          step={1}
          value={cur}
          disabled={count <= 1}
          onChange={(e) => turnTo(Number(e.target.value), false)}
          aria-label="쪽 이동"
          style={{ "--fill": `${count > 1 ? (cur / (count - 1)) * 100 : 0}%` } as React.CSSProperties}
        />
        <span className="r-count" aria-live="polite">
          <b>{label}</b> / {book.page_count}
        </span>
      </footer>

      {thumbs && (
        <div className="r-panel" role="dialog" aria-label="쪽 목록" onClick={() => setThumbs(false)}>
          <div className="r-panel-in" onClick={(e) => e.stopPropagation()}>
            <div className="r-panel-head">
              <b>쪽 목록</b>
              <span>{limited ? `전체 ${book.page_count}쪽 중 ${real}쪽 공개` : `${real}쪽`}</span>
              <button type="button" className="r-btn" onClick={() => setThumbs(false)} aria-label="닫기" autoFocus>
                <Icon d={I.close} />
              </button>
            </div>
            <ol className="r-thumbs">
              {book.pages.map((p, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className={visible.includes(i) ? "on" : ""}
                    onClick={() => {
                      setThumbs(false);
                      turnTo(spreadOf(i));
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={base + (book.thumbs[i] || p)} alt="" loading="lazy" style={{ aspectRatio: String(ratio) }} />
                    <span>{i + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
      {toast && (
        <div className="r-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
