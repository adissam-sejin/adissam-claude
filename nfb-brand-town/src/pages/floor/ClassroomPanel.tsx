import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp, useRun } from '../../ctx'
import { rpc } from '../../lib/api'
import { supabase, sharedUrl } from '../../lib/supabase'
import type { Completion, Course, MyCourse } from '../../lib/types'
import { fmtFullDay } from '../../lib/util'
import { makeCert } from '../../lib/cert'
import { Loading, Sheet, Sprite } from '../../components/ui'

// 2층 강의실: 내가 들은 강의를 한눈에 보고, 다시보기 강의실로 들어가고, 수료증을 모아 본다.
export default function ClassroomPanel() {
  const { me, session, reload, toast } = useApp()
  const nav = useNavigate()
  const [busy, run] = useRun()
  const [mine, setMine] = useState<MyCourse[] | null>(null)
  const [courses, setCourses] = useState<Course[]>([])
  const [certName, setCertName] = useState('')
  const [sheet, setSheet] = useState<null | 'pick' | 'done' | 'name'>(null)
  const [q, setQ] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [cert, setCert] = useState<Completion | null>(null)
  const [doneCourse, setDoneCourse] = useState('')
  const [doneDate, setDoneDate] = useState('')

  const load = useCallback(async () => {
    const [m, n] = await Promise.all([
      rpc<MyCourse[]>('get_my_courses'),
      supabase.from('cert_names').select('name').eq('user_id', session!.user.id).maybeSingle(),
    ])
    setMine(m)
    setCertName(n.data?.name ?? '')
  }, [session])
  useEffect(() => {
    void load()
    void supabase.from('courses').select('*').eq('active', true).order('sort').order('title')
      .then(({ data }) => setCourses((data ?? []) as Course[]))
  }, [load])
  if (!me) return null
  if (!mine) return <Loading />

  const open = mine.filter((c) => c.status === 'approved')
  const waiting = mine.filter((c) => c.status === 'requested')
  const taken = new Set(mine.map((c) => c.course_id))
  const canAsk = courses.filter((c) => !taken.has(c.id))
  const word = q.trim().toLowerCase()
  const shown = word ? canAsk.filter((c) => c.title.toLowerCase().includes(word)) : canAsk
  const paid = courses.filter((c) => c.kind === 'course')
  const requested = new Set(me.completions.filter((c) => c.status !== 'rejected').map((c) => c.course_id))
  const printed = certName || me.profile.nickname

  return (
    <>
      <section className="card stack">
        <h2>내 강의 {open.length}개</h2>
        <p className="muted small">들은 강의가 여기에 모여요. 다시보기는 기간 제한 없이 볼 수 있어요.</p>
        {open.length === 0 && waiting.length === 0 && <p className="empty">아직 등록된 강의가 없어요. 들은 강의를 알려 주세요.</p>}
        <div className="stack" style={{ gap: 12 }}>
          {open.map((c) => {
            const heard = c.live + c.replay
            return (
              <div key={c.course_id} className="mycourse">
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <b className="mycourse-title">{c.title}</b>
                  {c.completed && <span className="badge-done">🎓 수료</span>}
                </div>
                {c.total > 0 ? (
                  <>
                    <div className="meter" aria-hidden><i style={{ width: `${(heard / c.total) * 100}%` }} /></div>
                    <span className="muted small">{c.total}회 중 <b>{heard}회</b> 들음 · 🎥 라이브 {c.live} · ▶ 다시보기 {c.replay}</span>
                    <button className="btn primary wide" onClick={() => nav(`/watch/${c.course_id}`)}>🎬 강의실 들어가기</button>
                  </>
                ) : (
                  <span className="muted small">아직 회차가 준비되지 않았어요. 준비되면 다시보기가 올라와요.</span>
                )}
              </div>
            )
          })}
          {waiting.map((c) => (
            <div key={c.course_id} className="mycourse wait">
              <b className="mycourse-title">{c.title}</b>
              <div className="row between">
                <span className="muted small">⏳ 아디쌤이 수강을 확인하고 있어요</span>
                <button className="btn ghost small" disabled={busy}
                  onClick={() => run(async () => { await rpc('cancel_enrollment', { p_course_id: c.course_id }); await load(); toast('올린 것을 거두었어요.') })}>
                  거두기
                </button>
              </div>
            </div>
          ))}
        </div>
        <button className="btn wide" onClick={() => { setQ(''); setSheet('pick') }}>＋ 들은 강의 추가하기</button>
        <p className="muted small">🎥 라이브에 참여했거나 ▶ 다시보기를 기준 시간만큼 보면 그 회차에 도장이 찍혀요. 회차의 90% 이상을 들으면 수료예요.</p>
      </section>

      <section className="card stack">
        <h2>수료증 {me.completions.filter((c) => c.status === 'approved').length}장</h2>
        <div className="row between">
          <span>수료증에 들어갈 이름: <b>{printed}</b></span>
          <button className="btn small" onClick={() => { setNameInput(certName); setSheet('name') }}>이름 바꾸기</button>
        </div>
        {me.completions.length === 0 && <p className="empty">아직 수료증이 없어요. 강의를 90% 이상 들으면 저절로 나와요.</p>}
        <ul className="list">
          {me.completions.map((c) => (
            <li key={c.id}>
              <span className="ico"><Sprite emoji={c.status === 'approved' ? (c.item?.emoji ?? '🎓') : '⏳'} image={c.status === 'approved' ? sharedUrl(c.item?.image_url) : null} /></span>
              <span className="txt">
                <b>{c.title}</b>
                {c.status === 'approved' ? `${fmtFullDay(c.completed_on)} 수료` : c.status === 'requested' ? '아디쌤이 확인하고 있어요' : '확인되지 않았어요'}
              </span>
              {c.status === 'approved' && <button className="btn small" onClick={() => setCert(c)}>수료증 보기</button>}
            </li>
          ))}
        </ul>
        <button className="btn ghost wide" onClick={() => setSheet('done')}>예전에 마친 강의 알리기</button>
      </section>

      {sheet === 'pick' && (
        <Sheet title="어떤 강의를 들으셨나요?" onClose={() => setSheet(null)}>
          <p className="muted">들은 강의를 눌러 주세요. 아디쌤이 확인하면 「내 강의」에 생기고 다시보기가 열려요.</p>
          {canAsk.length > 8 && <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="강의 이름으로 찾기" />}
          {canAsk.length === 0 && <p className="empty">지금 고를 수 있는 강의가 없어요.</p>}
          {canAsk.length > 0 && shown.length === 0 && <p className="empty">찾는 강의가 없어요.</p>}
          <ul className="list">
            {shown.map((c) => (
              <li key={c.id}>
                <span className="ico" aria-hidden>{c.kind === 'free' ? '🎟️' : '📘'}</span>
                <span className="txt"><b>{c.title}</b>{c.kind === 'free' ? '무료특강' : '강의'}</span>
                <button className="btn primary small" disabled={busy}
                  onClick={() => run(async () => { await rpc('request_enrollment', { p_course_id: c.id }); await load(); toast('알렸어요. 아디쌤이 확인하면 열려요.') })}>
                  들었어요
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {sheet === 'name' && (
        <Sheet title="수료증에 들어갈 이름" onClose={() => setSheet(null)}>
          <p className="muted">본명이든 별명이든 원하는 이름을 적어 주세요. 이 이름은 나와 아디쌤만 볼 수 있고, 지금까지 받은 수료증에도 똑같이 들어가요.</p>
          <label className="field">이름
            <input className="input" value={nameInput} onChange={(e) => setNameInput(e.target.value)} maxLength={20} placeholder={me.profile.nickname} />
          </label>
          <p className="muted small">비워 두면 별명({me.profile.nickname})이 들어가요.</p>
          <button className="btn primary big" disabled={busy}
            onClick={() => run(async () => { await rpc('set_cert_name', { p_name: nameInput }); await load(); setSheet(null); toast('이름을 바꿨어요.') })}>
            이 이름으로 하기
          </button>
        </Sheet>
      )}

      {sheet === 'done' && (
        <Sheet title="예전에 마친 강의 알리기" onClose={() => setSheet(null)}>
          <p className="muted">이 사이트를 쓰기 전에 마친 강의가 있으면 알려 주세요. 아디쌤이 확인하면 수료증이 나와요.</p>
          <label className="field">마친 강의
            <select className="input" value={doneCourse} onChange={(e) => setDoneCourse(e.target.value)}>
              <option value="">강의를 골라 주세요</option>
              {paid.filter((c) => !requested.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label className="field">마친 날 (기억나는 만큼, 비워도 돼요)
            <input className="input" type="date" value={doneDate} onChange={(e) => setDoneDate(e.target.value)} />
          </label>
          <button className="btn primary big" disabled={busy || !doneCourse}
            onClick={() => run(async () => {
              await rpc('request_completion', { p_course_id: doneCourse, p_completed_on: doneDate || null, p_note: '' })
              await reload()
              setDoneCourse(''); setDoneDate(''); setSheet(null)
              toast('알렸어요. 아디쌤이 확인하면 수료증이 나와요.')
            })}>
            알리기
          </button>
        </Sheet>
      )}

      {cert && <CertSheet cert={cert} name={printed} onClose={() => setCert(null)} />}
    </>
  )
}

// 수료증 한 장: 화면으로 보고, 그림으로 저장한다.
function CertSheet({ cert, name, onClose }: { cert: Completion; name: string; onClose: () => void }) {
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const blob = await makeCert({ no: cert.cert_no, name, course: cert.title, date: fmtFullDay(cert.completed_on) })
      const fileName = `brandtown-certificate-${String(cert.cert_no).padStart(4, '0')}.png`
      const file = new File([blob], fileName, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = fileName; a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 5000)
      toast('수료증을 내려받았어요.')
    } catch {
      toast('수료증 그림을 만들지 못했어요. 잠시 뒤에 다시 눌러 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title="수료증" onClose={onClose}>
      <div className="cert">
        <p className="muted small">제 {String(cert.cert_no).padStart(4, '0')} 호</p>
        <h2>수료증</h2>
        <p className="who">{name}</p>
        <p>위 사람은 <b>「{cert.title}」</b> 과정을<br />성실히 마쳤기에 이 증서를 드립니다.</p>
        <p>{fmtFullDay(cert.completed_on)}</p>
        <div className="seal">아는<br />디자이너</div>
      </div>
      <button className="btn primary big" disabled={busy} onClick={() => void save()}>수료증 그림으로 저장하기</button>
    </Sheet>
  )
}
