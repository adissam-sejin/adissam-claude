import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useApp } from '../ctx'
import { AppError, rpc } from '../lib/api'
import type { CourseRoom, RoomSession } from '../lib/types'
import { youtubeId } from '../lib/youtube'
import { Player } from '../components/Player'
import { Celebrate, Loading } from '../components/ui'

const done = (s: RoomSession) => s.live || s.replay_done
const mins = (sec: number) => Math.floor(sec / 60)

// 회차 안내 글: 줄바꿈을 살리고, 주소는 누를 수 있게 한다.
function Body({ text }: { text: string }) {
  const parts: ReactNode[] = []
  text.split(/(https?:\/\/[^\s]+)/g).forEach((p, i) => {
    if (/^https?:\/\//.test(p)) parts.push(<a key={i} href={p} target="_blank" rel="noreferrer">{p}</a>)
    else if (p) parts.push(p)
  })
  return <div className="th-body">{parts}</div>
}

interface Tick { ignored?: boolean; watched_seconds?: number; replay_done?: boolean; stamped?: boolean; stars?: number; completed?: boolean }

// 영화관 같은 강의실: 큰 화면으로 다시보기를 보고, 옆에서 목차와 들은 표시를 본다.
export default function Watch() {
  const { courseId } = useParams()
  const [sp, setSp] = useSearchParams()
  const nav = useNavigate()
  const { me, reload } = useApp()
  const [room, setRoom] = useState<CourseRoom | null>(null)
  const [error, setError] = useState('')
  const [party, setParty] = useState<{ icon: string; title: string; lines: string[] } | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  useEffect(() => {
    setRoom(null); setError('')
    rpc<CourseRoom>('get_course_room', { p_course_id: courseId })
      .then((r) => { if (alive.current) setRoom(r) })
      .catch((e) => { if (alive.current) setError(e instanceof AppError ? e.message : '강의실을 열지 못했어요. 잠시 뒤에 다시 해 주세요.') })
  }, [courseId])

  const classroom = me?.floors.find((f) => f.kind === 'classroom')
  const back = () => nav(classroom ? `/floor/${classroom.id}` : '/building')

  // 처음 들어오면 아직 안 들은 회차부터 보여 준다. 한 번 정해지면 보는 도중에 저절로 바뀌지 않게 주소에 적어 둔다.
  const wanted = Number(sp.get('s'))
  const pinned = room?.sessions.find((s) => s.no === wanted)
  useEffect(() => {
    if (!room || pinned || room.sessions.length === 0) return
    const first = room.sessions.find((s) => s.video_url && !done(s)) ?? room.sessions.find((s) => s.video_url) ?? room.sessions[0]
    setSp({ s: String(first.no) }, { replace: true })
  }, [room, pinned, setSp])
  const cur = pinned
  const curId = cur?.id

  const onWatched = useCallback((seconds: number) => {
    if (!curId) return
    rpc<Tick>('watch_tick', { p_session_id: curId, p_seconds: seconds }).then((r) => {
      if (!alive.current || r.ignored) return
      setRoom((prev) => prev && ({
        ...prev,
        completed: prev.completed || Boolean(r.completed),
        sessions: prev.sessions.map((s) => s.id === curId ? { ...s, watched_seconds: r.watched_seconds ?? s.watched_seconds, replay_done: r.replay_done ?? s.replay_done } : s),
      }))
      if (r.completed) setParty({ icon: '🏅', title: '수료했어요!', lines: ['뱃지가 강의실 벽에 걸리고 수료증이 나왔어요.'] })
      else if (r.stamped) setParty({ icon: '🎓', title: '학점 1점!', lines: ['다시보기로 체크됐어요.', r.stars ? `별 ${r.stars}개도 함께 받았어요.` : '학점이 쌓였어요.'] })
      if (r.stamped || r.completed) void reload()
    }).catch(() => { /* 재생 중에는 조용히 넘어가고, 다음 번에 다시 보낸다 */ })
  }, [curId, reload])

  if (error) {
    return (
      <div className="th">
        <div className="th-top"><button className="th-back" onClick={back}>← 내 강의실로</button></div>
        <div className="th-msg"><p>{error}</p><button className="btn primary" onClick={back}>내 강의실로 돌아가기</button></div>
      </div>
    )
  }
  if (!room) return <div className="th"><Loading text="강의실 문을 여는 중이에요" /></div>

  const total = room.sessions.length
  const heard = room.sessions.filter(done).length
  const needCount = Math.ceil((total * room.complete_percent) / 100)
  const vid = youtubeId(cur?.video_url)
  const needMin = cur?.need_seconds ? Math.ceil(cur.need_seconds / 60) : null

  return (
    <div className="th">
      <div className="th-top">
        <button className="th-back" onClick={back}>← 내 강의실로</button>
        <b className="th-course">{room.course.title}</b>
      </div>
      {total === 0 ? (
        <div className="th-msg"><p>아직 이 강의의 회차가 준비되지 않았어요. 준비되면 여기에 다시보기가 올라와요.</p></div>
      ) : !cur ? (
        <Loading text="회차를 고르는 중이에요" />
      ) : (
        <div className="th-main">
          <div className="th-stage">
            {vid ? (
              <Player key={cur.id} videoId={vid} sessionId={cur.id} title={`${cur.no}강`} onWatched={onWatched} />
            ) : (
              <div className="th-empty">{cur.video_url ? '영상 주소가 올바르지 않아요. 아디쌤에게 알려 주세요.' : '이 회차는 아직 다시보기가 올라오지 않았어요.'}</div>
            )}
            <h1 className="th-title">{cur.no}강{cur.title ? ` · ${cur.title}` : ''}</h1>

            <div className="th-notice" role="status">
              {!room.enrolled ? (
                <p>관리자로 둘러보는 중이에요. 본 시간은 쌓이지 않아요.</p>
              ) : cur.live ? (
                <p><b>🎥 라이브로 참여한 회차예요.</b> 학점은 이미 받았어요. 다시보기는 언제든 볼 수 있어요.</p>
              ) : cur.replay_done ? (
                <p><b>✅ 다시보기로 체크됐어요.</b> 학점 1점을 받았어요. 몇 번이든 다시 볼 수 있어요.</p>
              ) : !vid ? (
                <p>다시보기가 올라오면 여기서 볼 수 있어요.</p>
              ) : needMin === null ? (
                <p>강의 길이가 아직 적혀 있지 않아서 체크 기준을 알려 드릴 수 없어요. 아디쌤에게 알려 주세요.</p>
              ) : (
                <>
                  <p>이 영상을 <b>{needMin}분 이상</b> 재생하면 「다시보기 봄」으로 체크되고 학점 1점을 받아요. <span className="th-sub">(강의 길이 {cur.duration_min}분의 {room.replay_percent}%)</span></p>
                  <div className="th-meter" aria-hidden><i style={{ width: `${Math.min(100, (cur.watched_seconds / (cur.need_seconds ?? 1)) * 100)}%` }} /></div>
                  <p className="th-sub">지금까지 <b>{mins(cur.watched_seconds)}분</b> 봤어요. 앞으로 {Math.max(1, needMin - mins(cur.watched_seconds))}분쯤 더 보면 돼요. 영상이 재생되는 동안만 시간이 쌓여요.</p>
                </>
              )}
            </div>

            {cur.body.trim() && (
              <section className="th-card">
                <h2>이 회차 안내</h2>
                <Body text={cur.body} />
              </section>
            )}
          </div>

          <aside className="th-list" aria-label="강의 목차">
            <h2>강의 목차</h2>
            <p className="th-sum">
              {room.completed ? <b>🎓 수료한 강의예요</b> : <><b>{total}회 중 {heard}회</b> 들었어요{heard < needCount ? ` · ${needCount - heard}회 더 들으면 수료` : ''}</>}
            </p>
            <div className="th-meter" aria-hidden><i style={{ width: `${total ? (heard / total) * 100 : 0}%` }} /></div>
            <ol>
              {room.sessions.map((s) => {
                const on = s.id === cur.id
                return (
                  <li key={s.id}>
                    <button className={`th-item${on ? ' on' : ''}${done(s) ? ' done' : ''}`} aria-current={on ? 'true' : undefined}
                      onClick={() => { setSp({ s: String(s.no) }, { replace: true }); window.scrollTo({ top: 0 }) }}>
                      <span className="th-mark" aria-hidden>{done(s) ? '✓' : s.no}</span>
                      <span className="th-item-txt">
                        <b>{s.no}강{s.title ? ` · ${s.title}` : ''}</b>
                        <span className="th-tags">
                          {s.duration_min ? <span>{s.duration_min}분</span> : null}
                          {s.live && <span className="tag-live">🎥 라이브 참여</span>}
                          {s.replay_done && <span className="tag-replay">▶ 다시보기 봄</span>}
                          {!done(s) && s.watched_seconds >= 60 && <span className="tag-ing">보는 중 {mins(s.watched_seconds)}분</span>}
                          {!s.video_url && <span>다시보기 준비 중</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
            <p className="th-sub">🎥 라이브 참여는 아디쌤이 체크해요. ▶ 다시보기는 기준 시간만큼 보면 저절로 체크돼요. 둘 중 하나면 그 회차를 들은 것으로 치고 학점 1점을 받아요.</p>
          </aside>
        </div>
      )}
      {party && <Celebrate icon={party.icon} title={party.title} lines={party.lines} onDone={() => setParty(null)} />}
    </div>
  )
}
