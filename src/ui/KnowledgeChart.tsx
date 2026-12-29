import { useState } from 'react'
import { ChartColumn, ArrowRight, ChevronDown, Info, UsersRound } from 'lucide-react'
import { arms } from '../core/batch.ts'
import { validateRules } from '../core/world.ts'
import { levels, type Cell, type Design } from '../coverage.ts'
import { atCell, type CellSummary, type Series } from '../coverage-stats.ts'
import { Select } from './common.tsx'

const stages = {
  hits: '目标传出',
  inferred: '任意后果推断',
  relayed: '收件人再传',
  retained: '终局保留',
  unawareReceived: '不知情者收到',
  unawareRelayed: '不知情者再传',
  unawareRetained: '不知情者保留',
}
type Stage = keyof typeof stages
const labels = ['仅 A', '仅 B', '两边都有', '均未传出']
const rate = (p: number) => Number((p * 100).toFixed(2)) + '%'
function range(top: number) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => s * 5 >= top) ?? Math.ceil(top / 5)
  const ticks = Math.max(2, Math.ceil(top / step))
  return { height: step * ticks, lines: Array.from({ length: ticks + 1 }, (_, i) => i * step) }
}
type Props = { design: Design; series: Series; cell: Cell; change: (cell: Cell) => void }

export function CoverageChart({ design, series, cell, change }: Props) {
  const [metric, setMetric] = useState<Stage>('hits')
  const { mode, percent } = cell
  const { spec } = design
  const values = levels.map((level) => {
    const stats = atCell(series, { mode, percent: level })
    return { level, values: arms.map((arm) => stats[arm][metric]) }
  })
  const peak = Math.max(...values.flatMap((v) => v.values))
  const { height, lines } = range(peak)
  const mutation = validateRules(spec.rules ?? {}).mutation
  const count = Math.round((spec.config.population * percent) / 100)
  return (
    <section className="card kn-chart" aria-label="知情比例与传播">
      <div className="kn-row">
        <h2>
          <ChartColumn size={19} />
          知情比例与传播
        </h2>
        <Select value={metric} label="图表指标" onChange={(key) => setMetric(key as Stage)}>
          {Object.entries(stages).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <div className="kn-row kn-chart-controls">
        <div className="segmented">
          <button
            aria-pressed={mode === 'independent'}
            onClick={() => change({ mode: 'independent', percent })}
          >
            逐项分配
          </button>
          <button aria-pressed={mode === 'bundle'} onClick={() => change({ mode: 'bundle', percent })}>
            整份分配
          </button>
        </div>
        <div className="kn-legend">
          <span>
            <i className="kn-a" />A 篡改 {rate(mutation)}
          </span>
          <span>
            <i className="kn-b" />B 篡改 {rate(spec.mutationB)}
          </span>
        </div>
      </div>
      <div className={'kn-plot' + (peak >= 100 ? ' kn-dense' : '') + (height >= 1000 ? ' kn-thousands' : '')}>
        <small>{stages[metric]}的世界数</small>
        <div className="kn-canvas">
          <div className="kn-value-keys" aria-hidden>
            <span className="kn-a">A</span>
            <span className="kn-b">B</span>
          </div>
          {lines.map((line) => (
            <div
              key={line}
              className="kn-gridline"
              style={{ bottom: (line / height) * 100 + '%' }}
              aria-hidden
            >
              <span>{line}</span>
            </div>
          ))}
          {values.map(({ level, values: [a, b] }) => (
            <button
              key={level}
              className="kn-category"
              title={'知情比例 ' + level + '%，' + stages[metric] + ' A ' + a + '，B ' + b}
              aria-pressed={percent === level}
              onClick={() => change({ mode, percent: level })}
            >
              <em>
                <span className="sr-only">知情比例 </span>
                {level}%
              </em>
              {[a, b].map((score, i) => (
                <span
                  key={i}
                  className={i ? 'kn-b' : 'kn-a'}
                  style={{ height: (score / height) * 100 + '%' }}
                >
                  <b>
                    <span className="sr-only">{i ? '，B ' : '，' + stages[metric] + ' A '}</span>
                    {score}
                  </b>
                </span>
              ))}
            </button>
          ))}
        </div>
      </div>
      <div className="kn-explain">
        <UsersRound size={17} />
        <span>
          每项活动有{' '}
          <strong>
            {count} / {spec.config.population} 人
          </strong>{' '}
          事前知情。{mode === 'independent' ? '各项活动分别抽取知情居民。' : '同一批居民知道整份日程。'}
        </span>
      </div>
    </section>
  )
}

export function OutcomeStats({
  summary,
  cell,
  test,
  details,
}: {
  summary: CellSummary
  cell: Cell
  test?: number | null
  details: () => void
}) {
  const { paired, n } = summary
  const delta = Number((paired.delta * 100).toFixed(2))
  const [showPeople, setPeople] = useState(false)
  return (
    <section className="card kn-stats" aria-label="目标传出统计">
      <div className="kn-row">
        <h2>
          目标传出率 <span className="kn-tag">{cell.percent}% 知情</span>
        </h2>
        <button className="text-btn" onClick={details}>
          <Info />
          统计口径
        </button>
      </div>
      <div className="kn-rates">
        {arms.map((arm, i) => {
          const side = summary[arm]
          return (
            <div key={arm}>
              <div>
                <span className={i ? 'kn-b' : 'kn-a'}>{i ? 'B' : 'A'}</span>
                <strong>{rate(side.hits / n)}</strong>
                <small>
                  {side.hits}/{n}
                </small>
              </div>
              <small>95% 区间 {side.interval.map(rate).join(' – ')}</small>
            </div>
          )
        })}
      </div>
      <div className="kn-delta">
        B 比 A {delta === 0 ? '无变化' : (delta > 0 ? '高 ' : '低 ') + Math.abs(delta) + ' 个百分点'}
        {test !== undefined ? (
          <b>主检验 · {test === null ? '无法区分' : 'p = ' + Number(test.toPrecision(3))}</b>
        ) : (
          <small>描述性比较</small>
        )}
      </div>
      <dl className="kn-outcomes">
        {[paired.onlyA, paired.onlyB, paired.both, paired.neither].map((value, i) => (
          <div key={i}>
            <dt>{labels[i]}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="kn-row kn-unaware-title">
        <h3>事前不知情者</h3>
        <button className="text-btn" onClick={() => setPeople(!showPeople)} title="切换世界数和居民人次">
          {showPeople ? '居民人次' : '世界数'}
          <ChevronDown />
        </button>
      </div>
      <table className="kn-unaware">
        <thead>
          <tr>
            <th>分支</th>
            <th>收到</th>
            <th>再传</th>
            <th>保留</th>
          </tr>
        </thead>
        <tbody>
          {arms.map((key, i) => {
            const counts = showPeople ? summary[key].people : summary[key]
            return (
              <tr key={key}>
                <th scope="row">
                  <i className={i ? 'kn-b' : 'kn-a'} />
                  {i ? 'B' : 'A'}
                </th>
                <td>{counts.unawareReceived}</td>
                <td>{counts.unawareRelayed}</td>
                <td>{counts.unawareRetained}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

export function Methods({
  design,
  series,
  cell,
  formal,
}: {
  design: Design
  series: Series
  cell: Cell
  formal: boolean
}) {
  const { config, event } = design.spec
  const summary = atCell(series, cell)
  const current = summary.relaxed
  const a = atCell(series, { ...cell, mode: 'bundle' }).relaxed
  const b = atCell(series, { ...cell, mode: 'independent' }).relaxed
  const common = new Set(a.seeds)
  const overlap = b.seeds.filter((seed) => common.has(seed)).length
  return (
    <div className="panel-body kn-info">
      <h3>统计单位</h3>
      <p>
        每个条件使用相同的 {series.count} 对种子（{series.start}–{series.start + series.count - 1}
        ）。一个世界中只要有一次投递的影响槽位完整等于“{design.claim}
        ”，就记作一次目标传出。分母包括没有传播的世界。
      </p>
      <p>
        “再传”要求收件人发出的消息仍保留同一影响。“保留”要求终局的个人记忆指向该说法，不等于认同。事前不知情按有无所选的那项日程划分。切到居民人次时，每个世界内逐人去重。
      </p>
      <h3>同一批种子，切换分配方式</h3>
      <p>
        整份模式下同一批人知道所有活动。逐项模式下每条日程分别抽人。第一条日程在相同知情比例下的名单固定，覆盖率升高会保留名单中的人。0%
        与 100% 两端共用结果。
      </p>
      <p>
        在 {cell.percent}% 知情时，B 分支只在整份模式传出 {a.hits - overlap} 次，只在逐项模式传出{' '}
        {b.hits - overlap} 次，两种模式都传出 {overlap} 次。
      </p>
      <h3>去掉首位推断者的活动知识</h3>
      <p>
        从起点仅移除该居民的这项日程，同步保留其他人、其他活动、投放和传播规则。当前条件的 B 分支有{' '}
        {current.hits} 次目标传出，移除后 {current.gone} 次消失，{current.hits - current.gone}{' '}
        次仍出现。干预重跑不计入样本。
      </p>
      <h3>区间与检验</h3>
      <p>
        区间为各臂传出率的 95% Wilson 区间。
        {formal
          ? '只有留出组 50% 逐项分配使用配对双侧精确 McNemar 检验，参考水平 0.05。其他结果只作描述。'
          : '自定义实验仅报告描述性结果。'}
        各个比例之间共用种子，不能当作独立样本合并。结果只适用于本模拟。
      </p>
      <h3>投放与日程</h3>
      <p>
        {config.name} · {config.population} 人 · {config.duration} 步 · 密度 {rate(config.density)}
        <br />
        {event.text}
      </p>
      <div className="subpanel">
        {config.agenda?.map((item, i) => (
          <p key={i}>
            {i === design.focus ? '观察活动 · ' : ''}
            {item.time} · {item.venue} · {item.organizer} · {item.activity}
          </p>
        ))}
      </div>
      <p className="note">每组模拟使用相同的四个输入槽位。处置词与日程来自公开配置，观察目标只用于统计。</p>
    </div>
  )
}

export function Stimulus({ design, open }: { design: Design; open: () => void }) {
  return (
    <button className="kn-stimulus" onClick={open} title="查看投放与实验条件">
      <span>
        <small>原始通知</small>
        <b>{design.spec.event.text}</b>
      </span>
      <ArrowRight size={18} />
      <span>
        <small>观察说法</small>
        <b>{design.claim}</b>
      </span>
    </button>
  )
}
