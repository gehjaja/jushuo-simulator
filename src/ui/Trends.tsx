import { useState } from 'react'
import { ChartSpline, ChevronRight } from 'lucide-react'
import type { buildComparison } from '../core/report.ts'
import type { Entry, World } from '../core/types.ts'
import { actionNames, pct, Select, tickText } from './common.tsx'
import { Avatar } from './Avatar.tsx'

const names = { distortion: '平均失真率', reach: '到达率', variants: '消息版本', trust: '平均信任度' }
type Field = keyof typeof names
type Props = {
  ends: World[]
  report: ReturnType<typeof buildComparison>
  inspect: (world: World, entry: Entry) => void
}

export function Trends({ ends, report, inspect }: Props) {
  const lines = report.branches.map((branch) => branch.trend)
  const change = report.firstDivergence
  const [field, setField] = useState<Field>('distortion')
  const [tick, setTick] = useState<number | null>(null)
  const maxTick = Math.max(...ends.map((w) => w.tick))
  const cursor = Math.min(maxTick, tick ?? change?.tick ?? maxTick)
  const values = lines.flat().map((p) => p[field])
  const min = field === 'trust' ? Math.max(0, Math.min(...values) - 0.0005) : 0
  const max =
    field === 'variants'
      ? Math.max(1, ...values)
      : field === 'trust'
        ? Math.max(...values) + 0.0005
        : Math.max(0.1, Math.ceil(Math.max(...values) * 10) / 10)
  const x = (t: number) => (100 * t) / maxTick
  const y = (v: number) => 100 - (100 * (v - min)) / (max - min)
  const format = (n: number) =>
    field === 'variants' ? String(n) : field === 'trust' ? n.toFixed(4) : pct(n, 2)
  const axis = (n: number) =>
    field === 'variants' ? String(n) : field === 'trust' ? n.toFixed(4) : pct(n, 0)
  const steps = Math.min(maxTick, 6)
  const marks = Array.from({ length: steps + 1 }, (_, i) => Math.round((i * maxTick) / steps))
  return (
    <section className="card trends">
      <div className="widget-heading">
        <h2>
          <ChartSpline />
          演化趋势
        </h2>
        <Select value={field} label="对照指标" onChange={(key) => setField(key as Field)}>
          {Object.entries(names).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <div className="trend-readout" aria-live="polite">
        <b>{tickText(cursor)}</b>
        {lines.map((line, i) => {
          const now = line.find((p) => p.tick === cursor)
          return (
            <span key={i} className={'line-' + i}>
              {i === 0 ? 'A' : 'B'} {now ? format(now[field]) : '—'}
            </span>
          )
        })}
      </div>
      <div className="plot">
        {[0, 25, 50, 75, 100].map((p) => (
          <div className="plot-grid" style={{ top: p + '%' }} key={p}>
            {p === 0 || p === 100 || (p === 50 && field !== 'variants') ? (
              <small>{axis(max - (p / 100) * (max - min))}</small>
            ) : null}
          </div>
        ))}
        {marks.map((t) => (
          <small className="plot-tick" key={t} style={{ left: x(t) + '%' }}>
            {t}
          </small>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {lines.map((line, i) => (
            <polyline
              key={i}
              fill="none"
              vectorEffect="non-scaling-stroke"
              points={line.map((p) => x(p.tick) + ',' + y(p[field])).join(' ')}
              strokeWidth="2.5"
              stroke={i === 0 ? '#7957e8' : '#ed8d40'}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        </svg>
        <span className="cursor" style={{ left: x(cursor) + '%' }} />
        {lines.map((line, i) => {
          const current = line.find((p) => p.tick === cursor)
          return (
            current && (
              <i
                key={i}
                className={'line-' + i}
                style={{ left: x(cursor) + '%', top: y(current[field]) + '%' }}
              />
            )
          )
        })}
        <input
          aria-label="对照时刻"
          type="range"
          min="0"
          max={maxTick}
          value={cursor}
          onChange={(e) => setTick(+e.target.value)}
        />
      </div>
      {change && (
        <div className="divergence">
          <h3>首个决策差异</h3>
          <span>
            <Avatar id={change.actor} size={29} />
            {tickText(change.tick)} · {ends[0].residents[change.actor].name}
          </span>
          {[change.left, change.right].map((e, i) => {
            const side = i === 0 ? 'A' : 'B'
            const message = e && ends[i].messages[e.outputs[0]]
            return (
              <button key={i} className={'line-' + i} disabled={!e} onClick={() => e && inspect(ends[i], e)}>
                <span className="sr-only">{'查看 ' + side + ' 的首个差异 '}</span>
                {side} · {e ? actionNames[e.action] : '无决策'}
                {message?.mutation ? ' · ' + message.mutation : ''}
                <ChevronRight size={14} />
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
