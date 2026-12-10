// 유튜브 주소에서 영상 번호를 뽑고, 사이트 안에서 재생하는 데 필요한 도구를 불러온다.

export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null
  const s = url.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`)
    const host = u.hostname.replace(/^www\.|^m\./, '')
    if (host === 'youtu.be') return /^[\w-]{11}$/.test(u.pathname.slice(1, 12)) ? u.pathname.slice(1, 12) : null
    if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return null
    const v = u.searchParams.get('v')
    if (v && /^[\w-]{11}$/.test(v)) return v
    const m = u.pathname.match(/^\/(?:embed|live|shorts|v)\/([\w-]{11})/)
    return m ? m[1] : null
  } catch {
    return null
  }
}

// 유튜브 플레이어 가운데 이 화면에서 쓰는 부분만 적어 둔다.
export interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  setPlaybackRate(rate: number): void
  mute(): void
  unMute(): void
  isMuted(): boolean
  destroy(): void
  cueVideoById?(id: string): void
  getVideoData?(): { video_id?: string; title?: string } | undefined
  getPlaylist?(): string[] | null
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer
}
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

export const YT_PLAYING = 1
export const YT_PAUSED = 2
export const YT_ENDED = 0

let loading: Promise<YTNamespace> | null = null
export function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  loading ??= new Promise<YTNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!) }
    const tag = document.createElement('script')
    tag.src = 'https://www.youtube.com/iframe_api'
    tag.onerror = () => { loading = null; reject(new Error('youtube')) }
    document.head.appendChild(tag)
    window.setTimeout(() => { if (!window.YT?.Player) { loading = null; reject(new Error('youtube-timeout')) } }, 15000)
  })
  return loading
}

export const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

// 재생목록 주소에서 재생목록 번호를 뽑는다.
export function playlistId(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url.trim().startsWith('http') ? url.trim() : `https://${url.trim()}`)
    if (!/(^|\.)youtube(-nocookie)?\.com$|^youtu\.be$/.test(u.hostname.replace(/^www\.|^m\./, ''))) return null
    const id = u.searchParams.get('list')
    return id && /^[\w-]{10,}$/.test(id) ? id : null
  } catch {
    return null
  }
}

// 화면 밖에 숨겨 둔 재생기를 하나 만들어, 영상 정보나 재생목록을 읽는 데 쓴다.
async function hiddenPlayer(opts: Record<string, unknown>): Promise<{ player: YTPlayer; close: () => void } | null> {
  try {
    const YT = await loadYouTube()
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:120px'
    const inner = document.createElement('div')
    box.appendChild(inner)
    document.body.appendChild(box)
    return await new Promise((resolve) => {
      let done = false
      const close = () => { try { player.destroy() } catch { /* 이미 없음 */ } box.remove() }
      const finish = (ok: boolean) => { if (done) return; done = true; if (ok) resolve({ player, close }); else { close(); resolve(null) } }
      const player: YTPlayer = new YT.Player(inner, { host: 'https://www.youtube-nocookie.com', ...opts, events: { onReady: () => finish(true), onError: () => finish(false) } })
      window.setTimeout(() => finish(false), 12000)
    })
  } catch {
    return null
  }
}

const waitFor = <T,>(read: () => T | null, tries = 28, every = 250) =>
  new Promise<T | null>((resolve) => {
    let n = 0
    const t = window.setInterval(() => {
      const v = read()
      if (v !== null || ++n >= tries) { window.clearInterval(t); resolve(v) }
    }, every)
  })

export interface VideoInfo { id: string; title: string; minutes: number | null }

// 영상 여러 개의 제목과 길이(분)를 차례로 읽는다. 읽지 못한 영상은 제목이 비고 길이가 null 이다.
export async function videoInfos(ids: string[], onProgress?: (done: number) => void): Promise<VideoInfo[]> {
  const out: VideoInfo[] = []
  if (ids.length === 0) return out
  let h = await hiddenPlayer({ videoId: ids[0] })
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    let info: VideoInfo = { id, title: '', minutes: null }
    if (!h) h = await hiddenPlayer({ videoId: id })
    if (h) {
      const p = h.player
      if (i > 0) p.cueVideoById?.(id)
      const got = await waitFor(() => {
        const d = p.getDuration?.() ?? 0
        const v = p.getVideoData?.()
        return d > 0 && v?.video_id === id ? { d, title: v.title ?? '' } : null
      })
      if (got) info = { id, title: got.title, minutes: Math.max(1, Math.round(got.d / 60)) }
      else { h.close(); h = null } // 막힌 영상에서 멈추지 않게 재생기를 새로 만든다
    }
    out.push(info)
    onProgress?.(i + 1)
  }
  h?.close()
  return out
}

// 재생목록에 든 영상 번호들. 읽지 못하면 null (비공개 재생목록이거나 주소가 틀린 경우).
export async function playlistVideoIds(listId: string): Promise<string[] | null> {
  const h = await hiddenPlayer({ playerVars: { listType: 'playlist', list: listId } })
  if (!h) return null
  const ids = await waitFor(() => { const pl = h.player.getPlaylist?.(); return pl && pl.length ? pl : null }, 32)
  h.close()
  return ids
}
