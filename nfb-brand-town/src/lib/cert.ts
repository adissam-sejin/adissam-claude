// 수료증을 그림(1240×1754, A4 비율)으로 만든다.
export interface CertData { no: number; name: string; course: string; date: string }

const CREAM = '#fffdf6', GOLD = '#b89455', INK = '#33241c', RED = '#c4513d'

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    if (c.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch.trimStart() } else line += ch
  }
  if (line) lines.push(line)
  return lines
}

export async function makeCert(d: CertData): Promise<Blob> {
  const W = 1240, H = 1754
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  await document.fonts.load('80px Jua').catch(() => {})
  c.fillStyle = CREAM; c.fillRect(0, 0, W, H)
  // 두 겹 테두리
  c.strokeStyle = GOLD; c.lineWidth = 10; c.strokeRect(50, 50, W - 100, H - 100)
  c.lineWidth = 3; c.strokeRect(74, 74, W - 148, H - 148)
  // 모서리 장식
  c.fillStyle = GOLD
  for (const [x, y] of [[74, 74], [W - 74, 74], [74, H - 74], [W - 74, H - 74]]) { c.beginPath(); c.arc(x, y, 14, 0, Math.PI * 2); c.fill() }

  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = INK
  c.font = '34px Pretendard, sans-serif'; c.fillStyle = '#6f5b4e'
  c.fillText(`제 ${String(d.no).padStart(4, '0')} 호`, W / 2, 230)
  c.fillStyle = INK; c.font = '150px Jua, sans-serif'
  c.fillText('수 료 증', W / 2, 430)
  c.strokeStyle = GOLD; c.lineWidth = 4; c.beginPath(); c.moveTo(W / 2 - 180, 480); c.lineTo(W / 2 + 180, 480); c.stroke()

  let size = 96
  c.font = `${size}px Jua, sans-serif`
  while (c.measureText(d.name).width > W - 320 && size > 48) { size -= 4; c.font = `${size}px Jua, sans-serif` }
  c.fillText(d.name, W / 2, 680)

  c.font = '46px Pretendard, sans-serif'
  const lines = [...wrap(c, `위 사람은 「${d.course}」 과정을`, W - 300), '성실히 마쳤기에 이 증서를 드립니다.']
  lines.forEach((l, i) => c.fillText(l, W / 2, 860 + i * 78))

  c.font = '48px Pretendard, sans-serif'
  c.fillText(d.date, W / 2, 1280)
  c.font = '64px Jua, sans-serif'
  c.fillText('아는디자이너', W / 2 - 60, 1450)
  // 도장
  c.save(); c.translate(W / 2 + 250, 1425); c.rotate(-0.17)
  c.strokeStyle = RED; c.lineWidth = 9; c.beginPath(); c.arc(0, 0, 92, 0, Math.PI * 2); c.stroke()
  c.fillStyle = RED; c.font = '44px Jua, sans-serif'
  c.fillText('아는', 0, -8); c.fillText('디자이너', 0, 44)
  c.restore()
  c.fillStyle = '#9a8a7c'; c.font = '30px Pretendard, sans-serif'
  c.fillText('NFb 브랜드 타운', W / 2, 1610)

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/png'))
}
