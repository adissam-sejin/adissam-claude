import { useEffect, useRef, useState } from 'react'
import { useApp, useRun } from '../../ctx'
import { supabase } from '../../lib/supabase'
import { DEFAULT_DESIGN, loadCertDesign, makeCert, type CertDesign } from '../../lib/cert'
import { Loading } from '../../components/ui'

const SAMPLE = { no: 1, name: '김세진', course: '나만의 브랜드 건물 세우기', date: '2026년 12월 9일' }

// 수료증 디자인: 배경 그림·색·문구를 바꾸고, 바로 아래에서 미리 본다.
export function CertDesignAdmin() {
  const { toast, fail } = useApp()
  const [busy, run] = useRun()
  const [d, setD] = useState<CertDesign | null>(null)
  const [preview, setPreview] = useState('')
  const [dirty, setDirty] = useState(false)
  const last = useRef('')

  useEffect(() => { void loadCertDesign().then(setD) }, [])
  // 바꿀 때마다 잠깐 뒤에 미리 보기를 다시 그린다.
  useEffect(() => {
    if (!d) return
    const t = window.setTimeout(() => {
      makeCert(SAMPLE, d).then((blob) => {
        const url = URL.createObjectURL(blob)
        if (last.current) URL.revokeObjectURL(last.current)
        last.current = url
        setPreview(url)
      }).catch(() => {})
    }, 350)
    return () => window.clearTimeout(t)
  }, [d])
  if (!d) return <Loading />

  const set = (v: Partial<CertDesign>) => { setD({ ...d, ...v }); setDirty(true) }
  const upload = (file: File | undefined) =>
    run(async () => {
      if (!file) return
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'png'
      const path = `certs/${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from('shared').upload(path, file, { contentType: file.type })
      if (error) return fail(error)
      set({ bg_url: path })
      toast('배경 그림을 올렸어요. 아래 미리 보기를 확인하고 [저장하기]를 눌러 주세요.')
    })
  const save = (next: CertDesign) =>
    run(async () => {
      const { error } = await supabase.from('app_config').upsert({ key: 'certificate', value: next, updated_at: new Date().toISOString() })
      if (error) return fail(error)
      setD(next); setDirty(false)
      toast('수료증 디자인을 저장했어요. 이미 나간 수료증에도 똑같이 적용돼요.')
    })

  return (
    <section className="card stack">
      <h2>수료증 디자인</h2>
      <p className="muted small">배경 그림과 색, 문구를 바꿀 수 있어요. 번호·이름·강의 이름·날짜는 수료증마다 저절로 들어가요. 바꾸면 이미 나간 수료증도 새 디자인으로 보여요.</p>

      <div className="mem-act stack">
        <b>배경 그림</b>
        <p className="muted small">세로 A4 비율(가로 1240 × 세로 1754)로 만들어 주세요. 글자는 그림 위에 얹히니, 그림에는 테두리·무늬·로고만 넣고 가운데는 비워 주세요. 올리지 않으면 기본 테두리가 그려져요.</p>
        <input className="input" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        {d.bg_url && <button className="btn small" onClick={() => set({ bg_url: null })}>배경 그림 빼기 (기본 테두리로)</button>}
      </div>

      <label className="field">맨 위 큰 글자 (배경 그림에 이미 있으면 비워 주세요)
        <input className="input" value={d.title} maxLength={12} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="field">문구 — <b>{'{강의}'}</b> 자리에 강의 이름이 들어가요
        <textarea className="input" rows={3} value={d.body} maxLength={200} onChange={(e) => set({ body: e.target.value })} />
      </label>
      <label className="field">발급자 이름
        <input className="input" value={d.issuer} maxLength={20} onChange={(e) => set({ issuer: e.target.value })} />
      </label>
      <label className="check"><input type="checkbox" checked={d.show_seal} onChange={(e) => set({ show_seal: e.target.checked })} /><span>도장 찍기</span></label>
      {d.show_seal && (
        <label className="field">도장 글자 (두 줄까지)
          <textarea className="input" rows={2} value={d.seal_text} maxLength={20} onChange={(e) => set({ seal_text: e.target.value })} />
        </label>
      )}
      <label className="field">맨 아래 작은 글자
        <input className="input" value={d.footer} maxLength={30} onChange={(e) => set({ footer: e.target.value })} />
      </label>
      <div className="color-row">
        <label className="field">글자 색<input className="input" type="color" value={d.ink} onChange={(e) => set({ ink: e.target.value })} /></label>
        <label className="field">테두리 색<input className="input" type="color" value={d.accent} onChange={(e) => set({ accent: e.target.value })} /></label>
        <label className="field">도장 색<input className="input" type="color" value={d.seal} onChange={(e) => set({ seal: e.target.value })} /></label>
      </div>

      <b>미리 보기 {dirty && <span className="muted small">(아직 저장하지 않았어요)</span>}</b>
      {preview ? <img className="cert-preview" src={preview} alt="수료증 미리 보기" /> : <Loading text="그리는 중이에요" />}
      <button className="btn primary big" disabled={busy || !dirty} onClick={() => save(d)}>저장하기</button>
      <button className="btn ghost wide" disabled={busy} onClick={() => { setD(DEFAULT_DESIGN); setDirty(true) }}>처음 디자인으로 되돌리기</button>
    </section>
  )
}
