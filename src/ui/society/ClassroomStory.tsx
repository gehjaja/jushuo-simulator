import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarSearch,
  CheckCheck,
  ChevronRight,
  FastForward,
  FileCheck2,
  FlaskConical,
  Forward,
  Gamepad2,
  LockKeyhole,
  MessageCircle,
  MessageCircleOff,
  Pause,
  Play,
  RotateCcw,
  School,
} from 'lucide-react'
import { arms, runInquiry, type Arm, type Inquiry } from '../../society/inquiry.ts'
import { exampleInquiry, type InquiryView } from '../../society/inquiry-record.ts'
import { current } from '../../society/metrics.ts'
import type { Society } from '../../society/types.ts'
import type { Delivery } from '../../society/influence.ts'
import { Modal } from '../common.tsx'
import { Influence, TrailButton } from './Influence.tsx'
import { Avatar } from '../Avatar.tsx'
import { choices, classAt, featuredDelivery, linkedDelivery, type Classroom } from './classroom.ts'
import { ClassroomSeats, StudentThoughts } from './ClassroomSeats.tsx'
import './classroom.css'

function opening() {
  const { start, view } = exampleInquiry()
  return runInquiry(start, view.actor, view.topic)
}

function Opening({ scene, check, silent }: { scene: Classroom; check: () => void; silent: () => void }) {
  const { world, actor, counts, doubters } = scene
  const first = world.messages.find((m) => m.kind === 'claim' && m.topic === scene.topic)!
  return (
    <>
      <h1>
        明早的课，<span>真的取消了？</span>
      </h1>
      <div className="qs-chat">
        <Avatar id={first.from} size={46} />
        <div>
          <small>{world.people[first.from].name} · 班级群</small>
          <p>{first.text.replace('，', '，\n')}</p>
        </div>
      </div>
      <p className="qs-lead">
        <b>{counts.absent} 人</b>打算缺席。
        {doubters === counts.absent ? '可他们都觉得课多半没取消。' : '其中 ' + doubters + ' 人还在怀疑。'}
      </p>
      <div className="qs-prompt">
        <Avatar id={actor} size={30} />帮{world.people[actor].name}选下一步
      </div>
      <div className="qs-actions">
        <button className="qs-cta" onClick={check}>
          <CalendarSearch size={20} />
          查一下课表
        </button>
        <button onClick={silent}>
          <MessageCircleOff size={19} />
          先不回应
        </button>
      </div>
    </>
  )
}

const ways = { D: FileCheck2, C: MessageCircle, B: LockKeyhole }
function Checking({
  scene,
  choose,
  back,
}: {
  scene: Classroom
  choose: (key: Arm) => void
  back: () => void
}) {
  const reply = scene.first[scene.actor]!
  return (
    <>
      <h1>
        查到了，<span>明早照常上课。</span>
      </h1>
      <div className="qs-reply">
        <School size={27} />
        <div>
          <b>
            教务处 <CheckCheck size={16} /> 已核验
          </b>
          <p>{scene.world.messages[reply.message].text}</p>
        </div>
      </div>
      <div className="qs-prompt">赵一诺读完课表后，能分享什么？</div>
      <div className="qs-ways">
        {(Object.keys(ways) as (keyof typeof ways)[]).map((key) => {
          const Glyph = ways[key]
          return (
            <button key={key} onClick={() => choose(key)}>
              <Glyph size={19} />
              {choices[key]}
              <ChevronRight size={17} />
            </button>
          )
        })}
      </div>
      <button className="qs-link" onClick={back}>
        <ArrowLeft size={15} />
        回到消息
      </button>
    </>
  )
}

// Narrate only the displayed prefix. Newly exposed students are not counted as switches.
function update(scene: Classroom) {
  const { actor, world, arm, arrivals, changed, seats, reached } = scene
  const names = (ids: number[]) =>
    ids
      .slice(0, 3)
      .map((id) => world.people[id].name)
      .join('、') + (ids.length > 3 ? '等 ' + ids.length + ' 人' : '')
  const who = world.people[actor].name
  if (arrivals.includes(actor)) return who + '收到了教务处的回复，下一轮会读到。'
  if (changed.includes(actor) && seats[actor] === 'attend') return who + '看到了课表，改主意去上课了。'
  const returning = changed.filter((id) => seats[id] === 'attend')
  if (returning.length) return names(returning) + '改了主意，决定去上课。'
  if (changed.length) return names(changed) + '改了主意，决定不去上课。'
  if (arm === 'B') return '只有' + who + '能看到这份课表。'
  if (reached) return (arm === 'C' ? '口头转述' : '课表原件') + '已传到 ' + reached + ' 人手里。'
  return '已有 ' + (world.people.length - scene.counts.unread) + ' 人读过停课的消息。'
}

function Replay({
  scene,
  playing,
  play,
  seek,
  min,
}: {
  scene: Classroom
  playing: boolean
  play: (value: boolean) => void
  seek: (tick: number) => void
  min: number
}) {
  const { counts, tick, world, arm, exchange } = scene
  const end = world.config.duration
  return (
    <>
      <h1>
        <b>{counts.absent} 人</b>打算<span>不去上课</span>
      </h1>
      <p className="qs-lead">其中 {scene.doubters} 人仍在怀疑停课的消息。</p>
      <div className="qs-now">
        <b>
          <Forward size={17} />第 {tick} 轮 · {choices[arm]}
        </b>
        <p>{update(scene)}</p>
        {exchange && (
          <div className="qs-exchange">
            <strong>{exchange.signed ? '课表原件' : exchange.side === 1 ? '停课传言' : '口头转述'}</strong>
            {exchange.from < 0 ? '教务处' : world.people[exchange.from].name}
            <ArrowRight size={16} aria-label="发给" />
            {exchange.to.map((id) => world.people[id].name).join('、')}
          </div>
        )}
      </div>
      <div className="qs-playback">
        <button onClick={() => play(!playing)} aria-label={playing ? '暂停播放' : '继续播放'}>
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </button>
        <input
          type="range"
          aria-label="查看第几轮"
          aria-valuetext={'第 ' + tick + ' 轮'}
          value={tick}
          min={min}
          max={end}
          onChange={(e) => seek(+e.target.value)}
        />
        <span>
          {tick} / {end}
        </span>
      </div>
      <button className="qs-link" onClick={() => seek(end)}>
        直接看结局 <FastForward size={16} />
      </button>
    </>
  )
}

function Ending({
  run,
  scene,
  select,
  restart,
  replay,
  explore,
}: {
  run: Inquiry
  scene: Classroom
  select: (key: Arm) => void
  restart: () => void
  replay: () => void
  explore: () => void
}) {
  const { world, counts, arm, reached, seats, actor } = scene
  const total = world.people.length
  const count = (key: Arm) => current(run.lanes[key].at(-1)!, run.topic).acting
  const fewer = count('A') - counts.absent
  const attending =
    counts.attend === 1
      ? '只有' + world.people[seats.indexOf('attend')].name + '打算去上课。'
      : '有 ' + counts.attend + ' 人打算去上课。'
  const report = {
    A: '课并没取消。' + scene.doubters + ' 人觉得停课的可能性不到一半，却还是打算缺席。',
    B: '只有' + world.people[actor].name + '可以看课表。' + attending,
    C: '另有 ' + (reached - 1) + ' 人听到了转述，没看到原件。' + attending,
    D:
      '课表原件传到了 ' +
      reached +
      ' 人手里。比起先不回应，' +
      (fewer === 0
        ? '打算缺席的人数没变。'
        : (fewer > 0 ? '少' : '多') + '了 ' + Math.abs(fewer) + ' 人打算缺席。'),
  }
  return (
    <>
      <h1 aria-live="polite" aria-atomic="true">
        {counts.absent === total ? (
          '全班都打算缺席'
        ) : counts.absent === 1 ? (
          '只剩' + world.people[seats.indexOf('absent')].name + '不去'
        ) : (
          <>
            <b>{counts.absent} 人</b>打算缺席
          </>
        )}
      </h1>
      <p className="qs-lead">{report[arm]}</p>
      <div className="qs-prompt">点选不同做法，看看谁会改主意</div>
      <div className="qs-outcomes" role="group" aria-label="对比四种选择">
        {arms.map((key) => {
          const absent = count(key)
          return (
            <button
              key={key}
              aria-label={choices[key] + '，' + absent + ' 人不去'}
              aria-pressed={arm === key}
              onClick={() => select(key)}
            >
              <span className="qs-indicator" aria-hidden="true" />
              <span>{choices[key]}</span>
              <i>
                <span style={{ width: (100 * absent) / total + '%' }} />
              </i>
              <b>{absent} 人不去</b>
            </button>
          )
        })}
      </div>
      <div className="qs-actions">
        <button className="qs-cta" onClick={replay}>
          <Play size={17} />
          回看过程
        </button>
        <button onClick={restart}>
          <RotateCcw size={17} />
          重新选择
        </button>
      </div>
      <button className="qs-link" onClick={explore}>
        深入对比这局
        <ArrowRight size={16} />
      </button>
    </>
  )
}

type Stage = 'opening' | 'check' | 'watch'
export function ClassroomStory({
  leave,
  explore,
}: {
  leave: () => void
  explore: (start: Society, view: InquiryView) => void
}) {
  const [run] = useState(opening)
  const { start, topic, actor } = run
  const fork = start.tick,
    end = start.config.duration
  const [linked] = useState(() => linkedDelivery(run, location.search))
  const [arm, select] = useState<Arm>(linked ? 'D' : 'A')
  const [stage, setStage] = useState<Stage>(linked ? 'watch' : 'opening')
  const [tick, move] = useState(linked ? end : fork)
  const [playing, play] = useState(false)
  const [focus, inspect] = useState<number | null>(null)
  const [tracking, track] = useState<Delivery | null>(linked)
  const [pinned, pin] = useState<Delivery | null>(linked)
  const scene = classAt(run, arm, tick)
  const finished = tick === end
  const replaying = stage === 'watch' && !finished
  const trail = pinned ?? featuredDelivery(scene, replaying)
  const board = useRef<HTMLDivElement>(null)
  function showTrail(edge: Delivery) {
    pin(edge)
    track(null)
    requestAnimationFrame(() => {
      board.current?.scrollIntoView({ block: 'nearest' })
      board.current?.querySelector<HTMLButtonElement>('.ri-strip button')?.focus({ preventScroll: true })
    })
  }
  function openTrail(edge: Delivery) {
    play(false)
    inspect(null)
    track(edge)
  }
  const story = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!playing || finished) return
    const timer = setTimeout(() => move((t) => Math.min(t + 1, end)), 1450)
    return () => clearTimeout(timer)
  }, [playing, finished, tick])
  function go(target: Stage, key: Arm, at: number) {
    pin(null)
    setStage(target)
    select(key)
    move(at)
    play(target === 'watch')
    story.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }
  function watch(key: Arm) {
    go('watch', key, fork + (key === 'A' ? 1 : 2))
  }
  const restart = () => go('opening', 'A', fork)
  function compare() {
    const left = arm === 'D' ? 'A' : arm
    explore(start, { actor, topic, fork, tick, left, right: 'D', focus: actor })
  }
  const step =
    stage === 'opening'
      ? '班级群里的消息'
      : stage === 'check'
        ? '教务处的回复'
        : finished
          ? '同一班人，四种结局'
          : '看看大家怎么选'
  return (
    <div className="sx-lab qs-story">
      <header className="qs-header">
        <div className="sx-brand">
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          <strong>据说</strong>
          <span>微型人类社会实验室</span>
          <b>V2.1</b>
        </div>
        <button onClick={leave}>
          <FlaskConical size={17} />
          进入实验室 <ChevronRight size={16} />
        </button>
      </header>
      <main className="qs-stage">
        <div className="qs-storyline" tabIndex={-1} ref={story}>
          <p className="qs-tag">
            <Gamepad2 size={18} />
            青禾校园
            <i />
            {step}
          </p>
          {stage === 'opening' ? (
            <Opening scene={scene} check={() => go('check', 'B', fork + 1)} silent={() => watch('A')} />
          ) : stage === 'check' ? (
            <Checking scene={scene} choose={watch} back={restart} />
          ) : finished ? (
            <Ending
              scene={scene}
              run={run}
              restart={restart}
              replay={() => go('watch', arm, fork + 1)}
              select={(key) => {
                pin(null)
                select(key)
              }}
              explore={compare}
            />
          ) : (
            <Replay
              scene={scene}
              min={fork + 1}
              playing={playing}
              play={(value) => {
                pin(null)
                play(value)
              }}
              seek={(n) => {
                pin(null)
                play(false)
                move(n)
              }}
            />
          )}
        </div>
        <div className="qs-visual" ref={board}>
          {trail && <TrailButton w={scene.world} edge={trail} open={() => openTrail(trail)} />}
          <ClassroomSeats
            scene={scene}
            replay={replaying && !pinned}
            trail={trail}
            release={pinned ? () => pin(null) : undefined}
            inspect={(id) => {
              play(false)
              inspect(id)
            }}
          />
        </div>
      </main>
      <footer className="qs-footer">
        这局只有赵一诺能主动查课表。每个人自行决定是否转发和上课。
        <span>模拟示例 · 种子 {start.config.seed}</span>
      </footer>
      {focus !== null && (
        <StudentThoughts
          scene={scene}
          alternative={finished ? classAt(run, arm === 'D' ? 'A' : 'D', end) : undefined}
          id={focus}
          follow={openTrail}
          close={() => inspect(null)}
        />
      )}
      {tracking && (
        <Modal wide title="谁影响了谁" close={() => track(null)}>
          <Influence
            w={scene.world}
            initial={tracking}
            advance={
              replaying
                ? () => {
                    pin(null)
                    move(tick + 1)
                  }
                : undefined
            }
            pin={showTrail}
            board="座位图"
          />
        </Modal>
      )}
    </div>
  )
}
