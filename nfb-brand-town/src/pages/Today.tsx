import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp, useRun } from '../ctx'
import { rpc } from '../lib/api'
import { supabase } from '../lib/supabase'
import { BuildingView } from '../components/Building'
import { RecordSheet } from '../components/RecordSheet'
import { Guide } from '../components/Guide'
import { channelInfo, daysBetween, floorTitle, fmtDay } from '../lib/util'

export default function TodayPage() {
  const { me, today, reload, toast } = useApp()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [goalOpen, setGoalOpen] = useState(false)
  const [guide, setGuide] = useState(false)
  const [busy, run] = useRun()
  if (!me || !today) return null

  const sns = me.floors.filter((f) => f.kind === 'sns')
  const { count, goal, stamped } = me.week
  const left = goal - count
  // 동그라미는 크게 보이도록 한 줄에 4개까지만 놓는다.
  const dotN = Math.max(goal, count)
  const dotCols = dotN <= 4 ? dotN : dotN <= 6 ? 3 : 4
  const line = stamped
    ? '이번 주 도장을 받았어요. 정말 잘하셨어요!'
    : count === 0
      ? '이번 주 첫 기록을 남겨 볼까요?'
      : left === 1
        ? `이번 주 ${count}개 올리셨어요. 하나만 더 하면 도장이에요.`
        : `이번 주 ${count}개 올리셨어요. ${left}개 더 하면 도장이에요.`

  const undo = (id: string) =>
    run(async () => {
      await rpc('undo_record', { p_record_id: id })
      await reload()
      toast('기록을 되돌렸어요.')
    })

  const setGoal = (n: number) =>
    run(async () => {
      await supabase.from('profiles').update({ weekly_goal: n }).eq('id', me.profile.id)
      await reload()
      setGoalOpen(false)
    })

  return (
    <div className="split">
      <div className="sticky">
        <BuildingView b={me} onFloor={(f) => nav(`/floor/${f.id}`)} />
      </div>
      <div className="stack first-mobile">
        <section className="card stack">
          <h1>{me.profile.nickname}님, 반가워요</h1>
          <p style={{ fontSize: '1.15rem', fontWeight: 700 }}>{line}</p>
          <div className="dots" style={{ gridTemplateColumns: `repeat(${dotCols}, minmax(0, 92px))` }} aria-label={`이번 주 ${count}개, 목표 ${goal}개`}>
            {Array.from({ length: Math.max(goal, count) }, (_, i) => (
              <span key={i} className={`dot${i < count ? ' on' : ''}`} aria-hidden>{i < count ? '✍️' : ''}</span>
            ))}
          </div>
          {sns.length > 0 ? (
            <button className="btn primary big" onClick={() => setOpen(true)}>기록 남기기</button>
          ) : (
            <button className="btn primary big" onClick={() => nav('/building')}>먼저 채널 층을 올려 주세요</button>
          )}
          <div className="row between">
            <span className="muted">주간 목표: 일주일에 {goal}개</span>
            <button className="btn ghost small" onClick={() => setGoalOpen((v) => !v)}>목표 바꾸기</button>
          </div>
          {goalOpen && (
            <div className="stack" style={{ gap: 8 }}>
              <b>일주일에 몇 개를 남길까요?</b>
              <div className="goal-grid" role="group" aria-label="일주일 목표 개수">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button key={n} className={`chip${goal === n ? ' on' : ''}`} disabled={busy} aria-pressed={goal === n} aria-label={`일주일에 ${n}개`} onClick={() => setGoal(n)}>{n}</button>
                ))}
              </div>
              <p className="muted small">채널이 여러 개라면 넉넉하게, 처음이라면 가볍게 잡아 보세요. 언제든 바꿀 수 있어요.</p>
            </div>
          )}
          <button className="btn wide" onClick={() => setGuide(true)}>⭐ 별·도장·학점은 어떻게 받나요?</button>
        </section>

        {!today.expired && today.member_until && daysBetween(today.today, today.member_until) <= 7 && (
          <section className="card tight">
            <p><span aria-hidden>⏰</span> 이용 기간이 <b>{daysBetween(today.today, today.member_until) === 0 ? '오늘까지' : `${daysBetween(today.today, today.member_until)}일 남았어요`}</b> ({fmtDay(today.member_until)}까지). 이어서 쓰려면 아디쌤에게 알려 주세요.</p>
          </section>
        )}

        {today.recent_cheers.length > 0 && (
          <section className="card tight">
            <p><span aria-hidden>💐</span> {today.recent_cheers.slice(0, 3).map((c) => `${c.from}님`).join(', ')}이 응원했어요.</p>
          </section>
        )}

        <section className="card stack">
          <h2>이번 주에 남긴 기록</h2>
          <p className="muted small">월요일부터 오늘까지 [기록 남기기]로 남긴 것들이 여기에 모여요. 잘못 남겼으면 [되돌리기]를 눌러 주세요.</p>
          {today.week_records.length === 0 ? (
            <p className="empty">아직 비어 있어요. 작은 것 하나부터 남겨 보세요.</p>
          ) : (
            <ul className="list">
              {today.week_records.map((r) => {
                const f = me.floors.find((x) => x.id === r.floor_id)
                return (
                  <li key={r.id}>
                    <span className="ico" aria-hidden>{f ? channelInfo(f.channel_type).emoji : '📌'}</span>
                    <span className="txt">
                      <b>{f ? floorTitle(f) : ''} · {fmtDay(r.day)}{r.starred ? ' · ⭐' : ''}</b>
                      {r.note || (r.input_type === 'url' ? r.url : r.input_type === 'photo' ? '사진으로 남김' : '했어요')}
                    </span>
                    <button className="btn ghost small" onClick={() => undo(r.id)} disabled={busy}>되돌리기</button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="card stack">
          <div className="row between">
            <h2>도장판</h2>
            <span className="muted">지금까지 받은 도장 {today.stamp_weeks.length}개</span>
          </div>
          <div className="stampcard">
            {Array.from({ length: Math.max(8, Math.ceil((today.stamp_weeks.length + 1) / 8) * 8) }, (_, i) => (
              <span key={i} className={`stamp${i < today.stamp_weeks.length ? ' on' : ''}`}>{i < today.stamp_weeks.length ? <>잘했<br />어요</> : i + 1}</span>
            ))}
          </div>
          <p className="muted small">일주일 목표를 채우면 그 주에 도장 하나와 별 5개를 받아요. 한 판은 8주(두 달)치이고, 8칸을 다 채우면 새 판이 이어져요.</p>
        </section>
      </div>
      {guide && <Guide goal={goal} onClose={() => setGuide(false)} />}
      {open && <RecordSheet floors={sns} onClose={() => setOpen(false)} />}
    </div>
  )
}
