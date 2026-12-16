import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp, useRun } from '../ctx'
import { rpc } from '../lib/api'
import { supabase } from '../lib/supabase'
import { BuildingView } from '../components/Building'
import { RecordSheet } from '../components/RecordSheet'
import { Guide } from '../components/Guide'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/ui'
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
  const daysLeft = today.member_until ? daysBetween(today.today, today.member_until) : null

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
    <div className="home">
      <section className="card stack home-hero">
        <div>
          <h1>{me.profile.nickname}님, 반가워요</h1>
          <p className="hero-line">{line}</p>
        </div>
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
        <div className="row between hero-foot">
          <button className="link quiet" onClick={() => setGoalOpen(true)} aria-label={`일주일 목표 ${goal}개. 목표 바꾸기`}>
            <Icon name="target" size={20} /> 일주일 목표 <b>{goal}개</b> <Icon name="chevron" size={16} />
          </button>
          <button className="link quiet" onClick={() => setGuide(true)}>
            <Icon name="help" size={20} /> 별·도장 받는 법
          </button>
        </div>
      </section>

      <div className="home-bld">
        <BuildingView b={me} onFloor={(f) => nav(`/floor/${f.id}`)} />
        <p className="bld-hint">층을 누르면 방으로 들어가요</p>
      </div>

      <div className="stack home-rest">
        {!today.expired && daysLeft !== null && daysLeft <= 7 && (
          <p className="note-line">
            <span aria-hidden>⏰</span>
            <span>이용 기간이 <b>{daysLeft === 0 ? '오늘까지' : `${daysLeft}일 남았어요`}</b> ({fmtDay(today.member_until!)}까지). 이어서 쓰려면 아디쌤에게 알려 주세요.</span>
          </p>
        )}
        {today.recent_cheers.length > 0 && (
          <p className="note-line">
            <span aria-hidden>💐</span>
            <span>{today.recent_cheers.slice(0, 3).map((c) => `${c.from}님`).join(', ')}이 응원했어요.</span>
          </p>
        )}

        <section className="card stack">
          <div className="card-head">
            <h2>이번 주 기록</h2>
            <span className="count">{today.week_records.length}개</span>
          </div>
          {today.week_records.length === 0 ? (
            <p className="empty">아직 비어 있어요. 작은 것 하나부터 남겨 보세요.</p>
          ) : (
            <ul className="rows">
              {today.week_records.map((r) => {
                const f = me.floors.find((x) => x.id === r.floor_id)
                return (
                  <li key={r.id}>
                    <span className="row-ico" aria-hidden>{f ? channelInfo(f.channel_type).emoji : '📌'}</span>
                    <span className="row-txt">
                      <b>{f ? floorTitle(f) : ''}</b>
                      <span>{fmtDay(r.day)}{r.starred ? ' · ⭐ 별 받음' : ''}</span>
                      <span className="row-note">{r.note || (r.input_type === 'url' ? r.url : r.input_type === 'photo' ? '사진으로 남김' : '했어요')}</span>
                    </span>
                    <button className="link quiet" onClick={() => undo(r.id)} disabled={busy} aria-label={`${f ? floorTitle(f) : ''} ${fmtDay(r.day)} 기록 되돌리기`}>
                      <Icon name="undo" size={18} /> 되돌리기
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="card stack">
          <div className="card-head">
            <h2>도장판</h2>
            <span className="count">받은 도장 {today.stamp_weeks.length}개</span>
          </div>
          <div className="stampcard">
            {Array.from({ length: Math.max(8, Math.ceil((today.stamp_weeks.length + 1) / 8) * 8) }, (_, i) => (
              <span key={i} className={`stamp${i < today.stamp_weeks.length ? ' on' : ''}`}>{i < today.stamp_weeks.length ? <>잘했<br />어요</> : i + 1}</span>
            ))}
          </div>
          <p className="muted small">일주일 목표를 채우면 도장 하나와 별 5개를 받아요. 한 판은 8주치예요.</p>
        </section>
      </div>

      {goalOpen && (
        <Sheet title="일주일에 몇 개를 남길까요?" onClose={() => setGoalOpen(false)}>
          <div className="goal-grid" role="group" aria-label="일주일 목표 개수">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={`chip${goal === n ? ' on' : ''}`} disabled={busy} aria-pressed={goal === n} aria-label={`일주일에 ${n}개`} onClick={() => setGoal(n)}>{n}</button>
            ))}
          </div>
          <p className="muted">채널이 여러 개라면 넉넉하게, 처음이라면 가볍게 잡아 보세요. 언제든 바꿀 수 있어요.</p>
        </Sheet>
      )}
      {guide && <Guide goal={goal} onClose={() => setGuide(false)} />}
      {open && <RecordSheet floors={sns} onClose={() => setOpen(false)} />}
    </div>
  )
}
