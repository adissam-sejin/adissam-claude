import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../ctx'
import { BuildingView } from '../components/Building'
import { PaintSheet, SlotSheet } from '../components/Decorate'
import type { Placement } from '../lib/types'
import { floorNumber, floorTitle } from '../lib/util'
import { roomArt, slotKeys } from '../lib/rooms'
import { PhotoSheet } from '../components/PhotoSheet'
import { Icon } from '../components/Icon'
import SnsPanel from './floor/SnsPanel'
import ClassroomPanel from './floor/ClassroomPanel'
import LibraryPanel from './floor/LibraryPanel'
import LobbyPanel from './floor/LobbyPanel'

export default function FloorPage() {
  const { id } = useParams()
  const { me } = useApp()
  const nav = useNavigate()
  const [slot, setSlot] = useState<{ key: string; cur?: Placement } | null>(null)
  const [paint, setPaint] = useState(false)
  const [photo, setPhoto] = useState(false)
  const [deco, setDeco] = useState(false)
  const stage = useRef<HTMLDivElement>(null)

  // 꾸미기를 시작하면 방을 크게 보여 주고, 가운데부터 보이게 한다.
  useEffect(() => {
    const el = stage.current
    if (deco && el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [deco])
  useEffect(() => setDeco(false), [id])

  if (!me) return null
  const f = me.floors.find((x) => x.id === id)
  if (!f) return <Navigate to="/building" replace />
  // 강의실은 수료 뱃지로만 꾸며진다.
  const canDeco = f.kind !== 'classroom'
  const total = slotKeys(roomArt(f)).length
  const name = f.kind === 'rooftop' ? '옥상' : `${floorNumber(me.floors, f)} · ${floorTitle(f)}`

  return (
    <div className="split">
      <div className="sticky stack room-col">
        <div className="room-top">
          <button className="backlink" onClick={() => nav('/building')} aria-label="내 건물로 돌아가기"><Icon name="back" size={22} /> 내 건물</button>
          <h1 className="on-night">{name}</h1>
        </div>
        <div ref={stage} className={`stage${deco ? ' deco' : ''}`}>
          <div className="stage-in">
            <BuildingView
              b={me}
              only={f.id}
              onSlot={deco ? (_, key, cur) => setSlot({ key, cur }) : undefined}
              onFloor={!deco && canDeco ? () => setDeco(true) : undefined}
              tapLabel="이 방 꾸미기 시작"
            />
          </div>
        </div>
        {deco ? (
          <div className="deco-bar" role="status">
            <p><b>＋ 자리</b>를 누르면 물건을 놓을 수 있어요. 놓은 물건을 누르면 바꾸거나 치울 수 있어요.<span className="narrow-only"> 방을 옆으로 밀면 구석까지 보여요.</span></p>
            <div className="row">
              <span className="deco-count">{f.placements.length} / {total} 자리</span>
              <button className="btn primary small grow" onClick={() => setDeco(false)}><Icon name="check" size={20} /> 다 꾸몄어요</button>
            </div>
          </div>
        ) : (
          <nav className="quick" aria-label="이 방에서 할 수 있는 것">
            {canDeco && (
              <button className="main" onClick={() => setDeco(true)}>
                <span className="q-ico"><Icon name="sparkle" size={28} /></span><span>꾸미기 <small>{f.placements.length}/{total}</small></span>
              </button>
            )}
            {f.kind !== 'rooftop' && <button onClick={() => setPaint(true)}><span className="q-ico"><Icon name="roller" size={28} /></span>벽 색</button>}
            <button onClick={() => setPhoto(true)}><span className="q-ico"><Icon name="camera" size={28} /></span>인증사진</button>
          </nav>
        )}
        {f.kind === 'classroom' && <p className="on-night-sub small center">이 층은 수료 뱃지로 꾸며져요. 강의를 수료할 때마다 칠판 옆에 뱃지가 하나씩 걸려요.</p>}
      </div>
      <div className="stack">
        {f.kind === 'sns' && <SnsPanel f={f} />}
        {f.kind === 'classroom' && <ClassroomPanel />}
        {f.kind === 'library' && <LibraryPanel />}
        {f.kind === 'lobby' && <LobbyPanel />}
        {f.kind === 'rooftop' && (
          <section className="card stack">
            <h2>옥상 정원</h2>
            <p>나무와 화분, 등불을 놓아 꾸며 보세요. 지금까지 모은 별 {me.stars_earned}개가 건물 위 밤하늘에 떠 있어요.</p>
          </section>
        )}
      </div>
      {slot && <SlotSheet floor={f} slotKey={slot.key} current={slot.cur} onClose={() => setSlot(null)} />}
      {paint && <PaintSheet floor={f} onClose={() => setPaint(false)} />}
      {photo && <PhotoSheet b={me} floorId={f.id} onClose={() => setPhoto(false)} />}
    </div>
  )
}
