import { useId, useState } from 'react'
import { ArrowLeftRight, ArrowRight, GitFork, Route } from 'lucide-react'
import {
  arms,
  compareAt,
  conditions,
  states,
  type ActionState,
  type Arm,
  type Inquiry,
} from '../../society/inquiry.ts'
import type { InquiryView } from '../../society/inquiry-record.ts'
import { Icon, stamp } from './controls.tsx'
import { Avatar } from '../Avatar.tsx'

export const armColors = { A: '#586487', B: '#9e5818', C: '#6941d9', D: '#08786f' }
export const stateColors = { yes: '#7652df', no: '#129589', unread: '#99a4bf' }
export const delta = (x: number) => (x === 0 ? '0' : x > 0 ? '+' + x : '−' + Math.abs(x))

type FlowData = ReturnType<typeof compareAt>['flow']
type Link = FlowData['links'][number]
export type ChangeView = (patch: Partial<InquiryView>) => void

// The two columns share one scale. Each person occupies one slot on both
// sides even when all thirty end up in the same state. Empty categories
// retain their labels so that switching time never swaps their positions.
function diagram(flow: FlowData) {
  const choices = states.filter((k) => k !== 'unread' || flow.links.some((l) => l.from === k || l.to === k))
  const height = 204
  const band = height / choices.length
  const count = (side: 'from' | 'to', k: ActionState) =>
    flow.links.reduce((n, l) => n + (l[side] === k ? l.ids.length : 0), 0)
  const largest = Math.max(1, ...choices.flatMap((k) => [count('from', k), count('to', k)]))
  const unit = (band - 19) / largest
  const nodes = (side: 'from' | 'to') =>
    choices.map((k, i) => {
      const n = count(side, k)
      const top = band * (i + 0.5) - (n * unit) / 2
      return { k, n, top, size: n * unit, offset: 0 }
    })
  const left = nodes('from'),
    right = nodes('to')
  function take(list: ReturnType<typeof nodes>, state: ActionState, n: number) {
    const item = list.find((x) => x.k === state)!
    const y = item.top + unit * item.offset
    item.offset += n
    return y
  }
  const paths = flow.links.map((l) => {
    const n = l.ids.length,
      a = take(left, l.from, n),
      b = take(right, l.to, n),
      width = n * unit
    const curve = (y1: number, y2: number) => 'M8 ' + y1 + ' C190 ' + y1 + ' 214 ' + y2 + ' 396 ' + y2
    return {
      link: l,
      d:
        curve(a, b) +
        ' L396 ' +
        (b + width) +
        ' C214 ' +
        (b + width) +
        ' 190 ' +
        (a + width) +
        ' 8 ' +
        (a + width) +
        ' Z',
      strands: Array.from({ length: n - 1 }, (_, i) => curve(a + (i + 1) * unit, b + (i + 1) * unit)).join(
        ' ',
      ),
    }
  })
  return { height, left, right, paths }
}

function Streams({
  flow,
  labels,
  focus,
  choose,
}: {
  flow: FlowData
  labels: Record<ActionState, string>
  focus: number
  choose: (link: Link) => void
}) {
  const id = useId().replaceAll(':', '')
  const [hover, highlight] = useState<string>()
  const { height, left, right, paths } = diagram(flow)
  const name = (l: Link) => labels[l.from] + ' → ' + labels[l.to] + '，' + l.ids.length + ' 人'
  const caption = (items: typeof left) => (
    <div className="iq-captions">
      {items.map((n) => (
        <div key={n.k}>
          <b>
            {n.n}
            <small> 人</small>
          </b>
          <span title={labels[n.k]}>{labels[n.k]}</span>
        </div>
      ))}
    </div>
  )
  return (
    <>
      <div className="iq-flow">
        {caption(left)}
        <svg
          viewBox={'0 0 404 ' + height}
          preserveAspectRatio="none"
          aria-hidden="true"
          onPointerLeave={() => highlight(undefined)}
        >
          <defs>
            {paths.map(({ link: l }, i) => (
              <linearGradient key={i} id={id + 'stream' + i} x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor={stateColors[l.from]} />
                <stop offset="1" stopColor={stateColors[l.to]} />
              </linearGradient>
            ))}
          </defs>
          {paths.map(({ link: l, d, strands }, i) => {
            const selected = hover ? hover === l.from + l.to : l.ids.includes(focus)
            return (
              <g
                key={l.from + l.to}
                onPointerEnter={() => highlight(l.from + l.to)}
                onClick={() => choose(l)}
                style={{ cursor: 'pointer', opacity: selected ? 0.93 : hover ? 0.19 : 0.51 }}
              >
                <title>{name(l)}</title>
                <path d={d} fill={'url(#' + id + 'stream' + i + ')'} />
                {strands && (
                  <path
                    d={strands}
                    stroke="#fff"
                    strokeWidth=".5"
                    opacity=".53"
                    fill="none"
                    pointerEvents="none"
                  />
                )}
              </g>
            )
          })}
          {[left, right].map((items, side) =>
            items.map((n) => (
              <rect
                key={side + n.k}
                x={side ? 395 : 0}
                y={n.top - Math.max(0, 2 - n.size / 2)}
                rx="2"
                width="9"
                height={Math.max(4, n.size)}
                fill={stateColors[n.k]}
                opacity={n.size ? 1 : 0.3}
              />
            )),
          )}
        </svg>
        {caption(right)}
      </div>
      <div className="iq-links" aria-label="按行动流向选人">
        {flow.links.map((l) => (
          <button
            type="button"
            key={l.from + l.to}
            onClick={() => choose(l)}
            onPointerEnter={() => highlight(l.from + l.to)}
            onPointerLeave={() => highlight(undefined)}
            aria-label={name(l)}
            title={name(l)}
            aria-pressed={l.ids.includes(focus)}
          >
            <i style={{ background: stateColors[l.from] }} />
            <span>{labels[l.from]}</span>
            <ArrowRight size={12} />
            <i style={{ background: stateColors[l.to] }} />
            <span>{labels[l.to]}</span>
            <b>{l.ids.length}</b>
          </button>
        ))}
      </div>
    </>
  )
}

export function InquiryFlow({
  run,
  view,
  set,
  comparison,
}: {
  run: Inquiry
  view: InquiryView
  set: ChangeView
  comparison: ReturnType<typeof compareAt>
}) {
  const { flow, first, history, peak } = comparison
  const { left, right, focus } = view
  const { yes, no } = run.start.issues[view.topic]
  const labels = { yes, no, unread: '未读' }
  const group = flow.links.find((l) => l.ids.includes(focus))!
  const swap = () => set({ left: right, right: left })
  const select = (side: 'left' | 'right') => (
    <select
      aria-label={side === 'left' ? '对照左侧' : '对照右侧'}
      value={view[side]}
      onChange={(e) => {
        const arm = e.target.value as Arm
        if (arm === view[side === 'left' ? 'right' : 'left']) swap()
        else set({ [side]: arm })
      }}
    >
      {arms.map((a) => (
        <option key={a} value={a}>
          {a} · {conditions[a].name}
        </option>
      ))}
    </select>
  )
  const jump = first[0]
  return (
    <section className="sx-card iq-panel" aria-label="行动流向">
      <div className="sx-line sx-wrap-row">
        <h2>
          <GitFork size={18} />
          行动流向
        </h2>
        <div className="iq-pair">
          {select('left')}
          <Icon label="交换两侧" icon={ArrowLeftRight} onClick={swap} />
          {select('right')}
        </div>
      </div>
      <div className="iq-summary">
        <b>{flow.switched.length} 人改变行动</b>
        <span>{flow.exposure.length} 人仅一边已读</span>
        <span>
          {right} − {left} · {yes} <strong>{delta(flow.net)}</strong>
        </span>
        {jump && (
          <button type="button" className="sx-link" onClick={() => set({ tick: jump.tick, focus: jump.id })}>
            <Route size={15} />
            首次分歧 {stamp(jump.tick)}
          </button>
        )}
      </div>
      <div className="iq-history">
        <small>累计 {first.length} 人曾改变行动</small>
        <div
          className="iq-bars"
          role="img"
          aria-label={
            '每步分歧人数，从 ' +
            stamp(view.fork) +
            ' 至 ' +
            stamp(view.tick) +
            '，' +
            history.map((h) => h.switched).join('、')
          }
        >
          {history.map((h) => (
            <i
              key={h.tick}
              style={{ height: Math.max(2, (25 * h.switched) / run.start.people.length) }}
              className={h === peak ? 'is-peak' : h.switched ? 'is-gap' : ''}
              title={stamp(h.tick) + ' · ' + h.switched + ' 人选择不同'}
            />
          ))}
        </div>
        {peak ? (
          <button
            type="button"
            className="sx-link"
            onClick={() => set({ tick: peak.tick, focus: peak.focus })}
          >
            分歧峰值 {stamp(peak.tick)} · {peak.switched} 人
          </button>
        ) : (
          <small>截至 {stamp(view.tick)}</small>
        )}
      </div>
      <Streams flow={flow} labels={labels} focus={focus} choose={(link) => set({ focus: link.ids[0] })} />
      <div className="iq-people">
        <div className="sx-line sx-wrap-row">
          <small>
            所选流向 · {labels[group.from]} → {labels[group.to]} · {group.ids.length} 人
          </small>
          <small>点选头像查看个人对照</small>
        </div>
        <div className="iq-faces">
          {group.ids.map((i) => (
            <button
              type="button"
              key={i}
              onClick={() => set({ focus: i })}
              aria-pressed={i === focus}
              title={run.start.people[i].name}
              aria-label={'核对 ' + run.start.people[i].name}
            >
              <Avatar size={28} id={i} />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
