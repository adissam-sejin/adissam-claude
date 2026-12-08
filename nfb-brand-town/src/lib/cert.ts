// 수료증을 그림(1240×1754, A4 세로 비율)으로 만든다. 디자인은 관리 화면에서 바꾼다.
import { supabase, sharedUrl } from './supabase'

export interface CertData { no: number; name: string; course: string; date: string }

export interface CertDesign {
  bg_url: string | null   // 배경 그림 (없으면 기본 테두리)
  ink: string             // 글자 색
  accent: string          // 테두리·줄 색
  seal: string            // 도장 색
  title: string           // 맨 위 큰 글자 (비우면 안 씀)
  body: string            // 문구. {강의} 자리에 강의 이름이 들어간다
  issuer: string          // 발급자 (비우면 안 씀)
  seal_text: string       // 도장 글자 (두 줄까지)
  show_seal: boolean
  footer: string          // 맨 아래 작은 글자 (비우면 안 씀)
}

export const DEFAULT_DESIGN: CertDesign = {
  bg_url: null, ink: '#33241c', accent: '#b89455', seal: '#c4513d',
  title: '수 료 증', body: '위 사람은 「{강의}」 과정을\n성실히 마쳤기에 이 증서를 드립니다.',
  issuer: '아는디자이너', seal_text: '아는\n디자이너', show_seal: true, footer: 'NFb 브랜드 타운',
}

export async function loadCertDesign(): Promise<CertDesign> {
  const { data } = await supabase.from('app_config').select('value').eq('key', 'certificate').maybeSingle()
  return { ...DEFAULT_DESIGN, ...((data?.value ?? {}) as Partial<CertDesign>) }
}

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    if (c.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch.trimStart() } else line += ch
  }
  if (line) lines.push(line)
  return lines
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => resolve(im)
    im.onerror = () => resolve(null)
    im.src = url
  })
}

export async function makeCert(d: CertData, design: CertDesign = DEFAULT_DESIGN): Promise<Blob> {
  const W = 1240, H = 1754
  const g = { ...DEFAULT_DESIGN, ...design }
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  await document.fonts.load('80px Jua').catch(() => {})

  const bg = g.bg_url ? await loadImage(sharedUrl(g.bg_url) ?? g.bg_url) : null
  if (bg) {
    // 배경 그림을 종이에 꽉 차게 (넘치는 쪽은 가운데를 기준으로 자른다)
    const s = Math.max(W / bg.naturalWidth, H / bg.naturalHeight)
    const w = bg.naturalWidth * s, h = bg.naturalHeight * s
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H)
    c.drawImage(bg, (W - w) / 2, (H - h) / 2, w, h)
  } else {
    c.fillStyle = '#fffdf6'; c.fillRect(0, 0, W, H)
    c.strokeStyle = g.accent; c.lineWidth = 10; c.strokeRect(50, 50, W - 100, H - 100)
    c.lineWidth = 3; c.strokeRect(74, 74, W - 148, H - 148)
    c.fillStyle = g.accent
    for (const [x, y] of [[74, 74], [W - 74, 74], [74, H - 74], [W - 74, H - 74]]) { c.beginPath(); c.arc(x, y, 14, 0, Math.PI * 2); c.fill() }
  }

  c.textAlign = 'center'; c.textBaseline = 'alphabetic'
  c.fillStyle = g.ink; c.globalAlpha = 0.72
  c.font = '34px Pretendard, sans-serif'
  c.fillText(`제 ${String(d.no).padStart(4, '0')} 호`, W / 2, 230)
  c.globalAlpha = 1
  if (g.title.trim()) {
    c.font = '150px Jua, sans-serif'
    c.fillText(g.title, W / 2, 430)
    if (!bg) { c.strokeStyle = g.accent; c.lineWidth = 4; c.beginPath(); c.moveTo(W / 2 - 180, 480); c.lineTo(W / 2 + 180, 480); c.stroke() }
  }

  let size = 96
  c.font = `${size}px Jua, sans-serif`
  while (c.measureText(d.name).width > W - 320 && size > 48) { size -= 4; c.font = `${size}px Jua, sans-serif` }
  c.fillText(d.name, W / 2, 680)

  c.font = '46px Pretendard, sans-serif'
  const lines = g.body.replace(/\{강의\}/g, d.course).split('\n').flatMap((l) => (l.trim() ? wrap(c, l, W - 300) : ['']))
  lines.slice(0, 6).forEach((l, i) => c.fillText(l, W / 2, 860 + i * 78))

  c.font = '48px Pretendard, sans-serif'
  c.fillText(d.date, W / 2, 1280)
  const seal = g.show_seal && g.seal_text.trim()
  if (g.issuer.trim()) {
    c.font = '64px Jua, sans-serif'
    c.fillText(g.issuer, W / 2 - (seal ? 60 : 0), 1450)
  }
  if (seal) {
    const iw = g.issuer.trim() ? (c.font = '64px Jua, sans-serif', c.measureText(g.issuer).width) : 0
    c.save(); c.translate(g.issuer.trim() ? Math.min(W - 190, W / 2 - 60 + iw / 2 + 130) : W / 2, 1425); c.rotate(-0.17)
    c.strokeStyle = g.seal; c.lineWidth = 9; c.beginPath(); c.arc(0, 0, 92, 0, Math.PI * 2); c.stroke()
    c.fillStyle = g.seal
    const sl = g.seal_text.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 2)
    let fs = 44
    c.font = `${fs}px Jua, sans-serif`
    while (Math.max(...sl.map((x) => c.measureText(x).width)) > 150 && fs > 22) { fs -= 2; c.font = `${fs}px Jua, sans-serif` }
    if (sl.length === 1) c.fillText(sl[0], 0, fs * 0.36)
    else { c.fillText(sl[0], 0, -fs * 0.18); c.fillText(sl[1], 0, fs * 1.0) }
    c.restore()
  }
  if (g.footer.trim()) {
    c.fillStyle = g.ink; c.globalAlpha = 0.55; c.font = '30px Pretendard, sans-serif'
    c.fillText(g.footer, W / 2, 1610)
    c.globalAlpha = 1
  }
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/png'))
}
