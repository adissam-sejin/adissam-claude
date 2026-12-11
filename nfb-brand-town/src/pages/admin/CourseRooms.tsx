import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp, useRun } from '../../ctx'
import { rpc } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import type { Course } from '../../lib/types'
import { fmtDay } from '../../lib/util'
import { playlistId, playlistVideoIds, videoInfos, youtubeId } from '../../lib/youtube'
import { Loading } from '../../components/ui'

interface Req { user_id: string; course_id: string; created_at: string; profiles: { nickname: string }; courses: { title: string } }
interface BoardSession { id: string; no: number; title: string; video_url: string | null; duration_min: number | null; body: string; live_on: string | null; need_seconds: number | null }
interface Student { id: string; nickname: string; completed: boolean; progress: Record<string, { live: boolean; replay: boolean; watched_seconds: number }> }
interface Board { sessions: BoardSession[]; students: Student[]; others: { id: string; nickname: string }[] }

// 유튜브 영상의 길이(분)를 알아낸다. 못 알아내면 null.
const fetchMinutes = async (videoId: string) => (await videoInfos([videoId]))[0]?.minutes ?? null

interface BulkRow { id: string; title: string; minutes: number | null }

const EMPTY = { id: '', no: 1, title: '', video_url: '', duration_min: '', live_on: '', body: '' }

// 수강 관리: 수강 확인, 강의마다 수강생·회차(다시보기)·라이브 참여·현황
export function CourseRooms() {
  const { toast, fail } = useApp()
  const [busy, run] = useRun()
  const [reqs, setReqs] = useState<Req[] | null>(null)
  const [courses, setCourses] = useState<Course[] | null>(null)
  const [course, setCourse] = useState('')
  const [board, setBoard] = useState<Board | null>(null)
  const [part, setPart] = useState<'live' | 'sessions' | 'students' | 'status'>('sessions')
  const [form, setForm] = useState<typeof EMPTY | null>(null)
  const [liveNo, setLiveNo] = useState<string>('')
  const [showOthers, setShowOthers] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirmDel, setConfirmDel] = useState('')
  // 강의 찾기
  const [cq, setCq] = useState('')
  const [onlyShown, setOnlyShown] = useState(false)
  // 유튜브에서 한꺼번에 넣기
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [bulkRows, setBulkRows] = useState<BulkRow[] | null>(null)
  const [bulkNote, setBulkNote] = useState('')

  const loadReqs = useCallback(async () => {
    const { data } = await supabase.from('enrollments').select('user_id,course_id,created_at, profiles(nickname), courses(title)').eq('status', 'requested').order('created_at')
    setReqs((data ?? []) as unknown as Req[])
  }, [])
  const loadBoard = useCallback(async (id: string) => {
    if (!id) return setBoard(null)
    setBoard(await rpc<Board>('admin_course_board', { p_course_id: id }))
  }, [])
  useEffect(() => {
    void loadReqs()
    void supabase.from('courses').select('*').order('sort').order('title').then(({ data }) => setCourses((data ?? []) as Course[]))
  }, [loadReqs])
  useEffect(() => { setBoard(null); setForm(null); setPicked(new Set()); setLiveNo(''); setBulkOpen(false); setBulkRows(null); setBulkText(''); setBulkNote(''); void loadBoard(course).catch(fail) }, [course, loadBoard, fail])
  if (!reqs || !courses) return <Loading />

  const decide = (r: Req, ok: boolean) =>
    run(async () => {
      await rpc('admin_decide_enrollment', { p_user_id: r.user_id, p_course_id: r.course_id, p_approve: ok })
      await loadReqs(); if (r.course_id === course) await loadBoard(course)
      toast(ok ? `${r.profiles.nickname}님의 수강을 확인했어요. 다시보기가 열렸어요.` : '돌려보냈어요.')
    })

  const saveSession = () =>
    run(async () => {
      if (!form) return
      const url = form.video_url.trim()
      if (url && !youtubeId(url)) return toast('유튜브 주소를 알아볼 수 없어요. 주소를 처음부터 끝까지 복사해 붙여넣어 주세요.')
      const row = {
        course_id: course, no: Number(form.no), title: form.title.trim(), video_url: url || null,
        duration_min: form.duration_min ? Number(form.duration_min) : null, live_on: form.live_on || null, body: form.body,
      }
      const { error } = form.id
        ? await supabase.from('course_sessions').update(row).eq('id', form.id)
        : await supabase.from('course_sessions').insert(row)
      if (error) return toast(error.code === '23505' ? `${row.no}강은 이미 있어요. 회차 번호를 바꿔 주세요.` : '저장하지 못했어요. 적은 내용을 다시 확인해 주세요.')
      setForm(null)
      await loadBoard(course)
      toast(`${row.no}강을 저장했어요.`)
    })

  const getMinutes = () =>
    run(async () => {
      const id = youtubeId(form?.video_url)
      if (!id) return toast('먼저 유튜브 주소를 넣어 주세요.')
      const m = await fetchMinutes(id)
      if (m === null) return toast('길이를 가져오지 못했어요. 직접 적어 주세요.')
      setForm((f) => f && ({ ...f, duration_min: String(m) }))
      toast(`영상 길이는 ${m}분이에요.`)
    })

  // 붙여넣은 주소에서 영상들을 찾아 제목과 길이를 읽어 온다.
  const loadBulk = () =>
    run(async () => {
      const lines = bulkText.split(/\s+/).map((x) => x.trim()).filter(Boolean)
      if (lines.length === 0) return toast('유튜브 주소를 붙여넣어 주세요.')
      setBulkRows(null)
      let ids: string[] = []
      const list = lines.length === 1 ? playlistId(lines[0]) : null
      if (list) {
        setBulkNote('재생목록을 읽는 중이에요…')
        const got = await playlistVideoIds(list)
        if (!got) { setBulkNote(''); return toast('재생목록을 읽지 못했어요. 재생목록이 "일부 공개"나 "공개"인지 확인해 주세요.') }
        ids = got
      } else {
        const bad = lines.filter((l) => !youtubeId(l))
        if (bad.length) { setBulkNote(''); return toast(`유튜브 주소로 볼 수 없는 줄이 ${bad.length}개 있어요: ${bad[0].slice(0, 30)}`) }
        ids = lines.map((l) => youtubeId(l)!)
      }
      ids = [...new Set(ids)]
      setBulkNote(`영상 ${ids.length}개의 제목과 길이를 읽는 중이에요… (0/${ids.length})`)
      const infos = await videoInfos(ids, (n) => setBulkNote(`영상 ${ids.length}개의 제목과 길이를 읽는 중이에요… (${n}/${ids.length})`))
      setBulkRows(infos.map((v) => ({ id: v.id, title: v.title.slice(0, 80), minutes: v.minutes })))
      const missed = infos.filter((v) => v.minutes === null).length
      setBulkNote(missed ? `${missed}개는 길이를 읽지 못했어요. 만든 뒤에 [고치기]에서 길이를 적어 주세요.` : '')
    })
  const firstNo = (board?.sessions.at(-1)?.no ?? 0) + 1
  const saveBulk = () =>
    run(async () => {
      if (!bulkRows?.length) return
      const rows = bulkRows.map((r, i) => ({ course_id: course, no: firstNo + i, title: r.title.trim(), video_url: `https://youtu.be/${r.id}`, duration_min: r.minutes, body: '' }))
      const { error } = await supabase.from('course_sessions').insert(rows)
      if (error) return toast('회차를 만들지 못했어요. 회차가 99강을 넘지 않는지 확인해 주세요.')
      setBulkOpen(false); setBulkRows(null); setBulkText(''); setBulkNote('')
      await loadBoard(course)
      toast(`회차 ${rows.length}개를 만들었어요. 제목과 안내 글은 [고치기]에서 다듬을 수 있어요.`)
    })

  const picked0 = courses.find((c) => c.id === course) ?? null
  const cword = cq.trim().toLowerCase()
  const found = courses.filter((c) => (!onlyShown || c.active) && (!cword || c.title.toLowerCase().includes(cword)))
  const sessions = board?.sessions ?? []
  const live = sessions.find((s) => s.id === liveNo) ?? sessions[0]
  const heard = (st: Student) => sessions.filter((s) => st.progress[s.id]?.live || st.progress[s.id]?.replay).length

  return (
    <>
      <section className="card stack">
        <div className="row between">
          <h2>수강 확인을 기다리는 {reqs.length}건</h2>
          {reqs.length > 1 && (
            <button className="btn primary small" disabled={busy}
              onClick={() => run(async () => { const n = await rpc<number>('admin_approve_all_enrollments'); await loadReqs(); await loadBoard(course); toast(`${n}건을 모두 확인했어요.`) })}>
              모두 확인
            </button>
          )}
        </div>
        <p className="muted small">회원이 "이 강의 들었어요"라고 올린 것이에요. 확인하면 그 회원의 「내 강의」에 생기고 다시보기가 열려요.</p>
        {reqs.length === 0 && <p className="empty">기다리는 것이 없어요.</p>}
        <ul className="list">
          {reqs.map((r) => (
            <li key={r.user_id + r.course_id}>
              <span className="txt"><b>{r.profiles.nickname} · {r.courses.title}</b>올린 날 {fmtDay(r.created_at)}</span>
              <button className="btn primary small" disabled={busy} onClick={() => decide(r, true)}>확인</button>
              <button className="btn ghost small" disabled={busy} onClick={() => decide(r, false)}>돌려보내기</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <h2>강의별 관리</h2>
        {!picked0 ? (
          <>
            <p className="muted small">강의 {courses.length}개 가운데 회원에게 보이는 강의는 {courses.filter((c) => c.active).length}개예요. 이름으로 찾아서 골라 주세요.</p>
            <input className="input" placeholder="강의 이름으로 찾기" value={cq} onChange={(e) => setCq(e.target.value)} aria-label="강의 이름으로 찾기" />
            <label className="check"><input type="checkbox" checked={onlyShown} onChange={(e) => setOnlyShown(e.target.checked)} /><span>보이는 강의만 보기</span></label>
            {found.length === 0 && <p className="empty">찾는 강의가 없어요.</p>}
            <ul className="list course-pick">
              {found.slice(0, 40).map((c) => (
                <li key={c.id}>
                  <span className="txt"><b>{c.title}</b>{c.kind === 'free' ? '무료특강' : '유료 강의'} · {c.active ? '회원에게 보임' : '숨김'}</span>
                  <button className="btn primary small" onClick={() => setCourse(c.id)}>고르기</button>
                </li>
              ))}
            </ul>
            {found.length > 40 && <p className="muted small">{found.length}개 가운데 40개만 보여요. 이름을 더 적어서 좁혀 주세요.</p>}
          </>
        ) : (
          <>
            <div className="mycourse">
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <b className="mycourse-title">{picked0.title}</b>
                <button className="btn small" style={{ flex: 'none' }} onClick={() => setCourse('')}>다른 강의 고르기</button>
              </div>
              <span className="muted small">{picked0.kind === 'free' ? '무료특강' : '유료 강의'} · {picked0.active ? '회원에게 보이는 강의예요' : '지금은 숨겨져 있어요'}</span>
              {!picked0.active && (
                <>
                  <p className="muted small">숨긴 강의는 회원이 [들은 강의 추가하기]에서 고를 수 없어요. 회차를 미리 넣어 두는 것은 괜찮아요.</p>
                  <button className="btn wide" disabled={busy}
                    onClick={() => run(async () => {
                      const { error } = await supabase.from('courses').update({ active: true }).eq('id', picked0.id)
                      if (error) return fail(error)
                      setCourses(courses.map((c) => (c.id === picked0.id ? { ...c, active: true } : c)))
                      toast('이제 회원에게 보여요.')
                    })}>
                    회원에게 보이게 하기
                  </button>
                </>
              )}
            </div>
          </>
        )}
        {course && !board && <Loading />}
        {course && board && (
          <>
            <div className="seg" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }} role="tablist">
              <button className={`chip${part === 'sessions' ? ' on' : ''}`} role="tab" aria-selected={part === 'sessions'} onClick={() => setPart('sessions')}>회차·다시보기 {sessions.length}</button>
              <button className={`chip${part === 'students' ? ' on' : ''}`} role="tab" aria-selected={part === 'students'} onClick={() => setPart('students')}>수강생 {board.students.length}</button>
              <button className={`chip${part === 'live' ? ' on' : ''}`} role="tab" aria-selected={part === 'live'} onClick={() => setPart('live')}>라이브 참여 체크</button>
              <button className={`chip${part === 'status' ? ' on' : ''}`} role="tab" aria-selected={part === 'status'} onClick={() => setPart('status')}>수강 현황</button>
            </div>

            {part === 'sessions' && (
              <div className="stack">
                <p className="muted small">회차마다 다시보기 주소(유튜브 일부공개)와 강의 길이, 안내 글을 넣어요. 길이의 60% 이상 재생하면 다시보기로 체크되고 학점 1점을 받아요.</p>
                {sessions.length === 0 && !form && <p className="empty">아직 회차가 없어요. 1강부터 넣어 주세요.</p>}
                <ul className="list">
                  {sessions.map((s) => (
                    <li key={s.id}>
                      <span className="txt">
                        <b>{s.no}강{s.title ? ` · ${s.title}` : ''}</b>
                        {s.video_url ? '다시보기 있음' : '다시보기 없음'} · {s.duration_min ? `${s.duration_min}분 (${Math.ceil((s.need_seconds ?? 0) / 60)}분 이상 보면 체크)` : '길이 없음'}{s.body.trim() ? ' · 안내 글 있음' : ''}
                      </span>
                      <button className="btn small" onClick={() => { setConfirmDel(''); setForm({ id: s.id, no: s.no, title: s.title, video_url: s.video_url ?? '', duration_min: s.duration_min ? String(s.duration_min) : '', live_on: s.live_on ?? '', body: s.body }) }}>고치기</button>
                      {confirmDel === s.id ? (
                        <button className="btn danger small" disabled={busy}
                          onClick={() => run(async () => { const { error } = await supabase.from('course_sessions').delete().eq('id', s.id); if (error) return fail(error); setConfirmDel(''); await loadBoard(course); toast('회차를 지웠어요.') })}>
                          정말 지우기
                        </button>
                      ) : (
                        <button className="btn ghost small" onClick={() => setConfirmDel(s.id)}>지우기</button>
                      )}
                    </li>
                  ))}
                </ul>
                {confirmDel && <p className="muted small">회차를 지우면 그 회차를 들은 기록도 함께 지워져요.</p>}
                {!form && !bulkOpen && (
                  <>
                    <button className="btn primary wide" onClick={() => { setBulkOpen(true); setBulkRows(null); setBulkNote('') }}>📋 유튜브에서 한꺼번에 넣기</button>
                    <button className="btn wide" onClick={() => setForm({ ...EMPTY, no: (sessions.at(-1)?.no ?? 0) + 1 })}>＋ 회차 하나 추가하기</button>
                  </>
                )}
                {bulkOpen && (
                  <div className="mem-act stack">
                    <b>유튜브에서 한꺼번에 넣기</b>
                    <p className="muted small">유튜브 <b>재생목록 주소 하나</b>를 붙여넣거나, <b>영상 주소를 한 줄에 하나씩</b> 순서대로 붙여넣어 주세요. 제목과 길이를 읽어 와서 {firstNo}강부터 차례로 만들어요.</p>
                    <textarea className="input" rows={5} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'https://www.youtube.com/playlist?list=...\n또는\nhttps://youtu.be/...\nhttps://youtu.be/...'} />
                    <button className="btn primary wide" disabled={busy || !bulkText.trim()} onClick={loadBulk}>{busy && !bulkRows ? '읽는 중이에요…' : '영상 불러오기'}</button>
                    {bulkNote && <p className="muted small" role="status">{bulkNote}</p>}
                    {bulkRows && bulkRows.length === 0 && <p className="empty">영상을 찾지 못했어요.</p>}
                    {bulkRows && bulkRows.length > 0 && (
                      <>
                        <b>이렇게 만들어요 — 제목은 여기서 바로 고칠 수 있어요</b>
                        <ul className="list">
                          {bulkRows.map((r, i) => (
                            <li key={r.id}>
                              <span className="bulk-no">{firstNo + i}강</span>
                              <input className="input bulk-title" value={r.title} maxLength={80} aria-label={`${firstNo + i}강 제목`} placeholder="회차 제목"
                                onChange={(e) => setBulkRows(bulkRows.map((x) => (x.id === r.id ? { ...x, title: e.target.value } : x)))} />
                              <span className="muted small bulk-min">{r.minutes ? `${r.minutes}분` : '길이 모름'}</span>
                              <button className="btn ghost small" onClick={() => setBulkRows(bulkRows.filter((x) => x.id !== r.id))} aria-label={`${firstNo + i}강 빼기`}>빼기</button>
                            </li>
                          ))}
                        </ul>
                        <button className="btn primary big" disabled={busy} onClick={saveBulk}>회차 {bulkRows.length}개 만들기</button>
                      </>
                    )}
                    <button className="btn wide" onClick={() => { setBulkOpen(false); setBulkRows(null); setBulkNote('') }}>그만두기</button>
                  </div>
                )}
                {form && (
                  <div className="mem-act stack">
                    <b>{form.id ? `${form.no}강 고치기` : '새 회차'}</b>
                    <label className="field">몇 강인가요?<input className="input" inputMode="numeric" value={form.no} onChange={(e) => setForm({ ...form, no: Number(e.target.value.replace(/[^0-9]/g, '')) || 1 })} /></label>
                    <label className="field">회차 제목<input className="input" value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="예: 내 브랜드 한 줄 소개 쓰기" /></label>
                    <label className="field">다시보기 주소 (유튜브)<input className="input" value={form.video_url} onChange={(e) => setForm({ ...form, video_url: e.target.value })} placeholder="https://youtu.be/..." /></label>
                    <div className="row">
                      <label className="field grow">강의 길이 (분)<input className="input" inputMode="numeric" value={form.duration_min} onChange={(e) => setForm({ ...form, duration_min: e.target.value.replace(/[^0-9]/g, '') })} placeholder="예: 90" /></label>
                      <button className="btn small" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={getMinutes}>영상에서 가져오기</button>
                    </div>
                    <label className="field">라이브 한 날 (선택)<input className="input" type="date" value={form.live_on} onChange={(e) => setForm({ ...form, live_on: e.target.value })} /></label>
                    <label className="field">이 회차 안내 글 (영상 아래에 보여요)
                      <textarea className="input" rows={6} value={form.body} maxLength={5000} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="강의 요약, 과제, 자료 주소 등을 적어 주세요. 주소는 누를 수 있게 보여요." />
                    </label>
                    <div className="row">
                      <button className="btn primary grow" disabled={busy || !form.no} onClick={saveSession}>저장하기</button>
                      <button className="btn grow" onClick={() => setForm(null)}>그만두기</button>
                    </div>
                  </div>
                )}
                {sessions.length > 0 && <Link className="btn wide" to={`/watch/${course}`}>🎬 강의실 미리 보기</Link>}
              </div>
            )}

            {part === 'students' && (
              <div className="stack">
                <p className="muted small">수강생으로 등록된 회원만 이 강의의 다시보기를 볼 수 있어요.</p>
                {board.students.length === 0 && <p className="empty">아직 수강생이 없어요.</p>}
                <ul className="list">
                  {board.students.map((st) => (
                    <li key={st.id}>
                      <span className="txt"><b>{st.nickname}{st.completed ? ' · 🎓 수료' : ''}</b>{sessions.length}회 중 {heard(st)}회 들음</span>
                      <button className="btn ghost small" disabled={busy}
                        onClick={() => run(async () => { await rpc('admin_set_enrollments', { p_course_id: course, p_user_ids: [st.id], p_on: false }); await loadBoard(course); toast(`${st.nickname}님을 수강생에서 뺐어요. 들은 기록은 남아 있어요.`) })}>
                        빼기
                      </button>
                    </li>
                  ))}
                </ul>
                <b>수강생 등록하기</b>
                {board.others.length === 0 ? <p className="empty">모든 회원이 수강생이에요.</p> : (
                  <>
                    <div className="chips">
                      {board.others.map((m) => {
                        const on = picked.has(m.id)
                        return <button key={m.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { const n = new Set(picked); if (on) n.delete(m.id); else n.add(m.id); setPicked(n) }}>{m.nickname}</button>
                      })}
                    </div>
                    <button className="btn primary big" disabled={busy || picked.size === 0}
                      onClick={() => run(async () => { await rpc('admin_set_enrollments', { p_course_id: course, p_user_ids: [...picked], p_on: true }); const n = picked.size; setPicked(new Set()); await loadBoard(course); await loadReqs(); toast(`${n}명을 수강생으로 등록했어요.`) })}>
                      {picked.size}명 수강생으로 등록
                    </button>
                  </>
                )}
              </div>
            )}

            {part === 'live' && (
              <div className="stack">
                <p className="muted small">라이브에 참여한 회원을 눌러 주세요. 누르는 즉시 그 회차의 학점 1점이 쌓여요. 다시 누르면 풀려요.</p>
                {sessions.length === 0 ? <p className="empty">먼저 「회차·다시보기」에서 회차를 넣어 주세요.</p> : (
                  <>
                    <div className="chips" role="tablist" aria-label="회차 고르기">
                      {sessions.map((s) => <button key={s.id} className={`chip${live?.id === s.id ? ' on' : ''}`} role="tab" aria-selected={live?.id === s.id} onClick={() => setLiveNo(s.id)}>{s.no}강</button>)}
                    </div>
                    {live && (
                      <>
                        <b>{live.no}강{live.title ? ` · ${live.title}` : ''} — 라이브 참여 {board.students.filter((st) => st.progress[live.id]?.live).length}명</b>
                        {board.students.length === 0 && <p className="empty">수강생이 없어요. 아래에서 다른 회원을 눌러도 돼요.</p>}
                        <div className="chips">
                          {board.students.map((st) => {
                            const p = st.progress[live.id]
                            return (
                              <button key={st.id} className={`chip${p?.live ? ' on' : ''}`} aria-pressed={Boolean(p?.live)} disabled={busy}
                                onClick={() => run(async () => { await rpc('admin_set_live', { p_session_id: live.id, p_user_ids: [st.id], p_on: !p?.live }); await loadBoard(course) })}>
                                {p?.live ? '🎥 ' : ''}{st.nickname}{p?.replay ? ' (▶ 다시보기 봄)' : ''}
                              </button>
                            )
                          })}
                        </div>
                        {board.others.length > 0 && (
                          <>
                            <button className="btn ghost small" onClick={() => setShowOthers((v) => !v)}>{showOthers ? '다른 회원 접기' : `수강생이 아닌 회원 ${board.others.length}명 보기`}</button>
                            {showOthers && (
                              <>
                                <p className="muted small">여기서 누르면 수강생으로도 함께 등록돼요.</p>
                                <div className="chips">
                                  {board.others.map((m) => (
                                    <button key={m.id} className="chip" disabled={busy}
                                      onClick={() => run(async () => { await rpc('admin_set_live', { p_session_id: live.id, p_user_ids: [m.id], p_on: true }); await loadBoard(course); await loadReqs() })}>
                                      {m.nickname}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {part === 'status' && (
              <div className="stack">
                <p className="muted small">🎥 라이브 참여 · ▶ 다시보기 봄 · 숫자는 다시보기를 본 시간(분)이에요. 회차의 90% 이상을 들으면 저절로 수료돼요.</p>
                {board.students.length === 0 && <p className="empty">아직 수강생이 없어요.</p>}
                <ul className="list">
                  {board.students.map((st) => (
                    <li key={st.id} style={{ alignItems: 'flex-start' }}>
                      <span className="txt">
                        <b>{st.nickname} · {sessions.length}회 중 {heard(st)}회{st.completed ? ' · 🎓 수료' : ''}</b>
                        <span className="marks">
                          {sessions.map((s) => {
                            const p = st.progress[s.id]
                            const t = p?.live ? '🎥' : p?.replay ? '▶' : p?.watched_seconds ? `${Math.floor(p.watched_seconds / 60)}분` : '·'
                            return <span key={s.id} className={`mark${p?.live || p?.replay ? ' on' : ''}`} title={`${s.no}강`}><small>{s.no}</small>{t}</span>
                          })}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
    </>
  )
}
