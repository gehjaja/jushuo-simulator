import { useState } from 'react'
import { ChartNoAxesCombined, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Society } from '../../society/types.ts'
import { Icon, pc, stamp } from './controls.tsx'

// Observer view only. The actual count is computed retrospectively from the
// recorded decisions and is never a signal available to the resident.
export function Trajectory({
  w,
  topic,
  id,
  rewind,
}: {
  w: Society
  topic: number
  id: number
  rewind: (to: number) => void
}) {
  const frames = w.timeline.filter((f) => f.topic === topic)
  const [index, select] = useState(frames.length - 1)
  const { tick, people, affirm } = frames[index]
  const current = people[id]
  const others = affirm - Number(current.belief > 0.5)
  const prompt = w.issues[topic]
  const steps = frames.map((f) => f.people[id])
  const last = frames.length - 1
  const label = current.known ? (current.act ? prompt.yes : prompt.no) : '尚未处理消息'
  const x = (i: number) => (320 * (i + 0.5)) / steps.length
  const y = (value: number) => 6 + 84 * (1 - value)
  const key = [
    { key: 'belief', name: '私下相信', color: '#6746d1' },
    { key: 'expectation', name: '群体预期', color: '#276bbb' },
  ] as const
  const moves = steps.flatMap((step, i) =>
    i > 0 && steps[i - 1].known && step.act !== steps[i - 1].act ? [i] : [],
  )
  return (
    <section className="sx-trajectory" aria-label="个人认知轨迹">
      <div className="sx-line">
        <h3>
          <ChartNoAxesCombined size={17} />
          认知与行动轨迹
        </h3>
        <div className="sx-actions">
          <Icon label="查看前一刻" icon={ChevronLeft} disabled={!index} onClick={() => select(index - 1)} />
          <b>{stamp(tick)}</b>
          <Icon
            label="查看后一刻"
            icon={ChevronRight}
            disabled={index === last}
            onClick={() => select(index + 1)}
          />
        </div>
      </div>
      <div className="sx-track-legend">
        {key.map(({ key, name, color }) => (
          <span key={key} style={{ color }}>
            {name} <b>{current.known ? pc(current[key], 1) : '—'}</b>
          </span>
        ))}
      </div>
      <div className="sx-track-plot">
        <small>50%</small>
        <div>
          <svg aria-hidden="true" viewBox="0 0 320 111" preserveAspectRatio="none">
            {[6, 48, 90].map((h) => (
              <path key={h} d={`M0 ${h}H320`} stroke="#d8d9ea" strokeDasharray={h === 48 ? '4 3' : ''} />
            ))}
            {key.map(({ key, color }) => (
              <polyline
                key={key}
                fill="none"
                points={steps.map((p, i) => (p.known ? x(i) + ',' + y(p[key]) : '')).join(' ')}
                stroke={color}
                strokeWidth="2.3"
                strokeLinejoin="round"
                strokeDasharray={key === 'expectation' ? '5 3' : ''}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={`M${x(index)} 0V96`} stroke="#7a809a" />
            {key.map(({ key, color }) =>
              steps.map(
                (p, i) =>
                  p.known && (
                    <circle
                      key={key + i}
                      cx={x(i)}
                      cy={y(p[key])}
                      r={i === index ? 4.1 : last > 22 ? 1.4 : 2.4}
                      fill={color}
                      stroke="white"
                      strokeWidth={i === index ? 1.2 : 0}
                    />
                  ),
              ),
            )}
          </svg>
          <div className="sx-track-acts">
            {steps.map((p, i) => (
              <i
                key={i}
                className={i === index ? 'is-cursor' : ''}
                style={{
                  background: !p.known
                    ? '#d8dce8'
                    : p.act
                      ? p.belief < 0.5
                        ? '#cf6919'
                        : '#704fda'
                      : '#188576',
                }}
              />
            ))}
          </div>
          <input
            type="range"
            min="0"
            max={last}
            disabled={!last}
            value={index}
            aria-label="查看个人历史"
            aria-valuetext={stamp(tick) + '，' + label}
            onChange={(e) => select(+e.target.value)}
          />
        </div>
      </div>
      <div className="sx-line">
        <small>{stamp(frames[0].tick)}</small>
        <b>{label}</b>
        <small>{stamp(w.tick)}</small>
      </div>
      <p>
        另外 {people.length - 1} 人中有 {others} 人私下相信。
        {current.known && current.act && current.belief < 0.5 ? '此时虽有怀疑，仍采取了对应行动。' : ''}
      </p>
      <div className="sx-line sx-wrap-row">
        <small>点按曲线或拖动查看每一步</small>
        {index !== last && (
          <button className="sx-link" onClick={() => rewind(tick)}>
            回到 {stamp(tick)}
          </button>
        )}
      </div>
      {moves.length > 0 && (
        <div className="sx-tags">
          <small>行动改变</small>
          {moves.map((i) => (
            <button key={i} className="sx-tip" aria-pressed={i === index} onClick={() => select(i)}>
              {stamp(frames[i].tick)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
