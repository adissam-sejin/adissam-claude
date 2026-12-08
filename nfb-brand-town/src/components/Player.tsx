import { useCallback, useEffect, useRef, useState } from 'react'
import { YT_ENDED, YT_PLAYING, clock, loadYouTube, type YTPlayer } from '../lib/youtube'

const RATES = [1, 1.25, 1.5, 2]
const posKey = (id: string) => `bt_pos_${id}`
const readPos = (id: string) => { try { return Number(localStorage.getItem(posKey(id)) ?? 0) || 0 } catch { return 0 } }
const savePos = (id: string, t: number) => { try { localStorage.setItem(posKey(id), String(Math.floor(t))) } catch { /* 저장을 막아 둔 브라우저 */ } }

// 강의 영상 재생기.
// 유튜브의 제목·로고·공유 버튼이 보이지 않도록 영상 위아래를 잘라 내고, 영상 위를 덮어 누를 수 없게 한 뒤
// 재생·이동·속도·큰 화면 버튼을 따로 만든다. 재생한 시간(초)은 onWatched 로 알려 준다.
export function Player({ videoId, sessionId, title, onWatched }: {
  videoId: string
  sessionId: string
  title: string
  onWatched: (seconds: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const mount = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const pending = useRef(0)
  const watched = useRef(onWatched)
  const failed = useRef(false)
  watched.current = onWatched
  const [state, setState] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error'>('loading')
  const [started, setStarted] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rate, setRate] = useState(1)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  const [drag, setDrag] = useState<number | null>(null)
  // 일부 휴대폰(아이폰 등)은 영상을 직접 눌러야만 처음 재생이 된다. 그때는 덮개를 잠깐 치워 준다.
  const [needTap, setNeedTap] = useState(false)

  const flush = useCallback(() => {
    if (pending.current > 0) {
      const n = pending.current
      pending.current = 0
      watched.current(n)
    }
  }, [])

  useEffect(() => {
    let dead = false
    setState('loading'); setStarted(false); setTime(0); setDuration(0); setRate(1); setNeedTap(false)
    failed.current = false
    const holder = mount.current!
    const el = document.createElement('div')
    holder.appendChild(el)
    loadYouTube().then((YT) => {
      if (dead) return
      player.current = new YT.Player(el, {
        videoId,
        host: 'https://www.youtube-nocookie.com',
        width: '100%', height: '100%',
        playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, origin: window.location.origin },
        events: {
          onReady: () => {
            if (dead) return
            setState('ready')
            setDuration(player.current?.getDuration() ?? 0)
          },
          onStateChange: (e: { data: number }) => {
            if (dead) return
            if (e.data === YT_PLAYING) { setState('playing'); setStarted(true); setNeedTap(false); setDuration(player.current?.getDuration() ?? 0) }
            else if (e.data === YT_ENDED) { setState('ended'); flush(); savePos(sessionId, 0) }
            else if (e.data === 2) { setState('paused'); flush() }
          },
          onError: () => { if (!dead) { failed.current = true; setState('error'); setNeedTap(false) } },
        },
      })
    }).catch(() => { if (!dead) setState('error') })

    // 1초마다: 재생 중이고 화면이 보이면 "본 시간"으로 센다. 15초가 모이면 서버에 알린다.
    const timer = window.setInterval(() => {
      const p = player.current
      if (!p?.getPlayerState) return
      const playing = p.getPlayerState() === YT_PLAYING
      const t = p.getCurrentTime?.() ?? 0
      setTime(t)
      if (playing && document.visibilityState === 'visible') {
        pending.current += 1
        if (pending.current >= 15) flush()
        if (Math.floor(t) % 5 === 0) savePos(sessionId, t)
      }
    }, 1000)
    const hidden = () => { if (document.visibilityState !== 'visible') flush() }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', flush)
    return () => {
      dead = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', flush)
      flush()
      try { player.current?.destroy() } catch { /* 이미 사라진 재생기 */ }
      player.current = null
      holder.replaceChildren()
    }
  }, [videoId, sessionId, flush])

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const toggle = () => {
    const p = player.current
    if (!p || state === 'loading' || state === 'error') return
    if (state === 'playing') return p.pauseVideo()
    if (!started) {
      const at = readPos(sessionId)
      if (at > 5) p.seekTo(at, true)
    }
    p.playVideo()
    if (!started) {
      window.setTimeout(() => {
        const st = player.current?.getPlayerState?.()
        if (!failed.current && st !== YT_PLAYING && st !== 3) setNeedTap(true) // 3 = 불러오는 중
      }, 2500)
    }
  }
  const jump = (d: number) => {
    const p = player.current
    if (!p) return
    const t = Math.min(Math.max(0, p.getCurrentTime() + d), Math.max(0, duration - 1))
    p.seekTo(t, true)
    setTime(t)
  }
  const speed = () => {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]
    player.current?.setPlaybackRate(next)
    setRate(next)
  }
  const sound = () => {
    const p = player.current
    if (!p) return
    if (muted) p.unMute(); else p.mute()
    setMuted(!muted)
  }
  const big = () => {
    const el = box.current!
    if (document.fullscreenElement) return void document.exitFullscreen()
    if (el.requestFullscreen) el.requestFullscreen().catch(() => setFull((v) => !v))
    else setFull((v) => !v) // 아이폰처럼 큰 화면 기능이 없는 곳에서는 화면을 가득 채우는 것으로 대신한다
  }

  const shown = drag ?? time
  const cover = state === 'loading' ? '영상을 준비하고 있어요'
    : state === 'error' ? '영상을 불러오지 못했어요. 화면을 새로 고쳐도 안 되면 아디쌤에게 알려 주세요.'
    : state === 'ended' ? '끝까지 봤어요. 다시 보려면 눌러 주세요.'
    : !started ? (readPos(sessionId) > 5 ? `이어서 보기 (${clock(readPos(sessionId))}부터)` : '재생하기')
    : state === 'paused' ? '이어서 보기' : ''

  return (
    <div ref={box} className={`pl${full ? ' pl-full' : ''}`}>
      <div className="pl-screen">
        <div ref={mount} className="pl-frame" aria-hidden />
        {/* 영상 위를 덮어서 유튜브로 넘어가는 버튼을 누를 수 없게 한다 */}
        <button className={`pl-cover${state === 'playing' ? ' clear' : ''}${needTap ? ' pass' : ''}`} onClick={toggle} tabIndex={needTap ? -1 : 0} onContextMenu={(e) => e.preventDefault()}
          aria-label={state === 'playing' ? `${title} 잠깐 멈추기` : `${title} 재생하기`}>
          {needTap && <span className="pl-hint">영상 가운데를 한 번 눌러 주세요</span>}
          {state !== 'playing' && !needTap && (
            <span className="pl-cover-in">
              {state !== 'loading' && state !== 'error' && <span className="pl-bigplay" aria-hidden>▶</span>}
              <span>{cover}</span>
            </span>
          )}
        </button>
      </div>
      <div className="pl-bar">
        <input className="pl-seek" type="range" min={0} max={Math.max(1, Math.floor(duration))} value={Math.floor(shown)} disabled={!started}
          aria-label="영상 위치" aria-valuetext={`${clock(shown)} / ${clock(duration)}`}
          onChange={(e) => setDrag(Number(e.target.value))}
          onPointerUp={() => { if (drag !== null) { player.current?.seekTo(drag, true); setTime(drag); setDrag(null) } }}
          onKeyUp={() => { if (drag !== null) { player.current?.seekTo(drag, true); setTime(drag); setDrag(null) } }} />
        <div className="pl-btns">
          <button className="pl-btn main" onClick={toggle} disabled={state === 'loading' || state === 'error'}>{state === 'playing' ? '⏸ 멈춤' : '▶ 재생'}</button>
          <button className="pl-btn" onClick={() => jump(-10)} disabled={!started} aria-label="10초 뒤로">⏪ 10초</button>
          <button className="pl-btn" onClick={() => jump(10)} disabled={!started} aria-label="10초 앞으로">10초 ⏩</button>
          <span className="pl-time">{clock(shown)} / {clock(duration)}</span>
          <button className="pl-btn" onClick={speed} disabled={!started} aria-label={`재생 속도 ${rate}배`}>{rate}배속</button>
          <button className="pl-btn" onClick={sound} disabled={!started}>{muted ? '🔇 소리 켜기' : '🔊 소리'}</button>
          <button className="pl-btn" onClick={big}>{full ? '작은 화면' : '⛶ 큰 화면'}</button>
        </div>
      </div>
    </div>
  )
}
