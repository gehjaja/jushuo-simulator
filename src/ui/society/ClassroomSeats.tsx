import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Ellipsis, Hand, Minus, School } from 'lucide-react'
import { deliveryPath as traceHops, type Delivery as Edge } from '../../society/influence.ts'
import { Avatar } from '../Avatar.tsx'
import { Modal } from '../common.tsx'
import { pc } from './controls.tsx'
import { choices, plans, routesFor, type Classroom, type Seat } from './classroom.ts'

const signs = { attend: Check, absent: Minus, unread: Ellipsis }

type Center = { x: number; y: number }
// Each pair of desks has a shared aisle on either side. Carry the line along
// the nearest aisle and across the gap above the receiving row, clear of names.
function deliveryPath(points: Center[], width: number, r: number, from: number, to: number) {
  const a = points[from],
    b = points[to]
  const col = from % 6
  const side = col % 2 ? 1 : -1
  const neighbor = col + side
  const aisle =
    neighbor < 0 ? r * 0.47 : neighbor > 5 ? width - r * 0.47 : (points[col].x + points[neighbor].x) / 2
  const turn = r * 0.54
  if (a.y === b.y && Math.abs(from - to) === 1) {
    const d = Math.sign(b.x - a.x)
    return `M${a.x + d * r} ${a.y} H${b.x - d * r}`
  }
  const near = Math.abs(aisle - b.x) < r * 2.4
  const endY = near ? b.y : b.y - 1.26 * r
  const v = Math.sign(endY - a.y)
  const h = Math.sign(b.x - aisle)
  const bend = Math.min(turn, Math.abs(endY - a.y) / 2)
  const first = `M${a.x + side * r} ${a.y} Q${aisle} ${a.y} ${aisle} ${a.y + v * bend} V${endY - v * bend} Q${aisle} ${endY}`
  if (near) return `${first} ${b.x - h * r} ${b.y}`
  const x = b.x - r * 0.58
  return `${first} ${aisle + h * bend} ${endY} H${x - h * turn} Q${x} ${endY} ${x} ${b.y - r * 0.66}`
}

type Link = { from: number; to: number; id: number }
function Delivery({ links }: { links: Link[] }) {
  const svg = useRef<SVGSVGElement>(null)
  const [lines, draw] = useState<string[]>([])
  useLayoutEffect(() => {
    const area = svg.current!.parentElement!
    const portraits = Array.from(area.querySelectorAll<HTMLElement>('.qs-student'))
    function measure() {
      // Use the laid-out desk positions, not the temporary bounce on a change of plan.
      const points = portraits.map((p) => ({
        x: p.parentElement!.offsetLeft + p.offsetLeft + p.offsetWidth / 2,
        y: p.parentElement!.offsetTop + p.offsetTop + p.offsetHeight / 2,
      }))
      const r = portraits[0].offsetWidth / 2
      draw(links.map(({ from, to }) => deliveryPath(points, area.clientWidth, r, from, to)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    return () => observer.disconnect()
  }, [links])
  return (
    <svg aria-hidden="true" className="qs-delivery" ref={svg}>
      <defs>
        <marker
          id="qs-arrow"
          markerWidth="5.2"
          markerHeight="5.2"
          viewBox="0 0 6 6"
          refX="5.5"
          refY="3"
          orient="auto"
        >
          <path d="M0 0L6 3L0 6L1 3Z" fill="#5c32cf" />
        </marker>
      </defs>
      {lines.map((line, i) => (
        <g key={(links[i]?.id ?? '') + '-' + i}>
          <path d={line} stroke="white" strokeWidth={5} />
          <path
            d={line}
            stroke="#5c32cf"
            strokeWidth={2.1}
            strokeDasharray="6 3"
            markerEnd="url(#qs-arrow)"
          />
        </g>
      ))}
    </svg>
  )
}

export function ClassroomSeats({
  scene,
  inspect,
  replay,
  trail,
  release,
}: {
  scene: Classroom
  inspect: (id: number) => void
  replay: boolean
  trail: Edge | null
  release?: () => void
}) {
  const { world, seats, counts, changed, actor } = scene
  const message = replay ? scene.exchange : undefined
  const links: Link[] = message
    ? message.to.map((to) => ({ from: message.from, to, id: message.id }))
    : trail
      ? traceHops(world, trail).map(({ message, to }) => ({
          id: message,
          to,
          from: world.messages[message].from,
        }))
      : []
  const visible = links.filter((l) => l.from >= 0 && l.to !== l.from)
  return (
    <section className="qs-class" aria-label="全班的上课计划">
      <div className="qs-room">
        <div className="qs-wall">
          <div className="qs-board">
            {(Object.keys(plans) as Seat[]).map((seat) => {
              const Sign = signs[seat]
              return (
                <span key={seat} data-seat={seat}>
                  <i>
                    <Sign size={14} />
                  </i>
                  {plans[seat]}
                  <b>{counts[seat]}</b>
                </span>
              )
            })}
          </div>
        </div>
        <div className="qs-seats">
          {world.people.map(({ id, name }) => {
            const seat = seats[id],
              Sign = signs[seat]
            const title = name + ' · ' + plans[seat]
            return (
              <button
                key={id}
                className="qs-desk"
                data-seat={seat}
                data-actor={id === actor || undefined}
                data-relay={
                  links.some((l) => l.from === id)
                    ? 'sender'
                    : links.some((l) => l.to === id)
                      ? 'recipient'
                      : undefined
                }
                aria-label={'查看' + name + '的想法'}
                aria-description={title}
                aria-haspopup="dialog"
                title={title}
                onClick={() => inspect(id)}
              >
                <span className="qs-student" data-changed={changed.includes(id) || undefined}>
                  <Avatar id={id} />
                  <i>
                    <Sign size={15} />
                  </i>
                </span>
                <span className="qs-name">{name}</span>
              </button>
            )
          })}
          {!!visible.length && <Delivery links={visible} />}
        </div>
      </div>
      {release && trail ? (
        <p className="qs-hint">
          已追踪到{world.people[trail.to].name} · 第 {world.messages[trail.message].tick} 轮
          <button onClick={release}>回到示例路径</button>
        </p>
      ) : (
        <p className="qs-hint">
          <Hand size={15} />
          {replay && message ? '本轮消息示例 · 点头像看来源' : '点头像，看同学的想法和消息来源'}
        </p>
      )}
    </section>
  )
}

type Route = NonNullable<ReturnType<typeof routesFor>['rumor']>
function Path({ scene, route }: { scene: Classroom; route: Route }) {
  return (
    <div className="qs-route">
      {route.path.map((id, i) => (
        <span key={i}>
          {i > 0 && <ArrowRight size={14} aria-label="转给" />}
          {id < 0 ? <School size={19} /> : <Avatar size={23} id={id} />}
          {id < 0 ? '教务处' : scene.world.people[id].name}
        </span>
      ))}
    </div>
  )
}

export function StudentThoughts({
  scene,
  alternative,
  follow,
  id,
  close,
}: {
  scene: Classroom
  alternative?: Classroom
  follow: (edge: Edge) => void
  id: number
  close: () => void
}) {
  const { world, seats, tick, topic } = scene
  const { name, minds } = world.people[id]
  const { belief, expectation, reason } = minds[topic]
  const { rumor, echo, reply } = routesFor(scene, id)
  const unread = seats[id] === 'unread'
  const believers = world.people.filter((p) => p.id !== id && p.minds[topic].belief > 0.5).length
  return (
    <Modal title={name + '怎么想？'} close={close}>
      <div className="qs-thought panel-body">
        <div className="qs-portrait">
          <Avatar id={id} size={50} />
          <div>
            <small>
              第 {tick} 轮 · {name}
            </small>
            <p>{unread ? '还没读到这条消息，暂时没有决定。' : reason + '。'}</p>
          </div>
        </div>
        {!unread && (
          <div className="qs-beliefs">
            <p>
              自己相信停课<b>{pc(belief, 1)}</b>
            </p>
            <p>
              猜多少同学相信<b>{pc(expectation, 1)}</b>
            </p>
            <span>
              另外 {world.people.length - 1} 人里，{believers ? '有 ' + believers + ' 人' : '没有人'}
              觉得停课的可能性超过一半。
            </span>
          </div>
        )}
        {alternative && (
          <p className="qs-other">
            在「{choices[alternative.arm]}」那一局，{name}
            {alternative.seats[id] === 'unread'
              ? '还没读过消息'
              : (alternative.seats[id] === seats[id] ? '也选择' : '选择') +
                (alternative.seats[id] === 'absent' ? '不去上课' : '照常到课')}
            。
          </p>
        )}
        {reply && (
          <section>
            <h3>
              {reply.signed ? '课表原件' : '口头转述'} · 第 {reply.tick} 轮收到
            </h3>
            <Path scene={scene} route={reply} />
            <button className="ri-open" onClick={() => follow({ message: reply.message, to: id })}>
              追踪课表的影响
              <ArrowRight size={14} />
            </button>
            <p>
              {reply.pending
                ? '刚收到，还没读，下一轮才会考虑。'
                : reply.signed
                  ? '这份记录有教务处签名，可以核对。'
                  : '只听到了转述，没法核对原件。'}
            </p>
          </section>
        )}
        {rumor && (
          <section>
            <h3>{rumor.path.length === 1 ? '最早的说法' : '停课的消息从哪来？'}</h3>
            <Path scene={scene} route={rumor} />
            {echo && <Path scene={scene} route={echo} />}
            {rumor.path.length > 1 && (
              <button
                className="ri-open"
                onClick={() => follow({ message: (echo ?? rumor).message, to: id })}
              >
                追踪传言的影响
                <ArrowRight size={14} />
              </button>
            )}
            <p>
              {echo
                ? '这两条消息其实有同一个源头。'
                : rumor.pending
                  ? '消息刚送到，还没读。'
                  : '“' + rumor.text + '”'}
            </p>
          </section>
        )}
        <small>这是观察者看到的传播记录。同学只能根据自己收到的信息判断。</small>
      </div>
    </Modal>
  )
}
