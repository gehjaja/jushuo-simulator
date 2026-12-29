import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChartColumn,
  ChartNoAxesCombined,
  GitBranch,
  GitCompareArrows,
  RotateCcw,
} from 'lucide-react'
import {
  launch,
  progress,
  report,
  table,
  markdown,
  saveComparison,
  plans,
  sign,
  type Comparison,
  type Plan,
  type Report,
} from '../../society/parallel.ts'
import type { Society } from '../../society/types.ts'
import { saveFile } from '../common.tsx'
import { Action, Exports, Message, Timebar, colorStyle, pc, stamp } from './controls.tsx'
import { Batch } from './Batch.tsx'

const colors = ['#6b46db', '#0e7867', '#b95315', '#3666ba']
const metrics = {
  acting: '采取行动',
  know: '已知晓',
  doubtingAction: '不信却行动',
  affirm: '私下相信',
  meanTrust: '平均信任',
  belief: '平均相信程度',
  expectation: '群体预期',
  wrongMajority: '误判多数',
  groups: '组织数量',
  excluded: '个人排斥',
  groupExclusions: '集体排斥',
}
type Metric = keyof typeof metrics
function Curves({ comparison, r }: { comparison: Comparison; r: Report }) {
  const [metric, view] = useState<Metric>(comparison.plan === 'signals' ? 'expectation' : 'acting')
  const [hover, mark] = useState<number | null>(null)
  const [active, highlight] = useState<number | null>(null)
  const ratio = metric === 'meanTrust' || metric === 'expectation' || metric === 'belief'
  const series = comparison.lanes.map((l) =>
    l.world.timeline.filter((f) => f.topic === r.topic && f.tick >= r.fork).map((f) => f[metric]),
  )
  const index = hover !== null && hover >= r.fork && hover <= r.tick ? hover : r.tick
  const high = ratio
    ? 1
    : ['groups', 'excluded', 'groupExclusions'].includes(metric)
      ? Math.max(4, ...series.flat())
      : r.config.population
  const x = (t: number) => (1000 * (t - r.fork)) / (r.config.duration - r.fork)
  const y = (v: number) => 150 - (v / high) * 145
  const label = (v: number) => (ratio ? pc(v, 1) : String(v))
  return (
    <section className="sx-card sx-curves">
      <div className="sx-line">
        <h2>
          <ChartNoAxesCombined size={19} />
          演化轨迹
        </h2>
        <select aria-label="轨迹指标" value={metric} onChange={(e) => view(e.target.value as Metric)}>
          {Object.entries(metrics).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="sx-curve-layout">
        <div className="sx-curve">
          <div className="sx-yaxis">
            {[high, high / 2, 0].map((v) => (
              <span key={v}>{ratio ? pc(v) : v}</span>
            ))}
          </div>
          <div className="sx-canvas">
            <svg aria-hidden viewBox="0 0 1000 155" preserveAspectRatio="none">
              {[5, 77.5, 150].map((h) => (
                <path key={h} d={`M0 ${h}H1000`} stroke="#dedfea" strokeDasharray={h === 150 ? '' : '4 5'} />
              ))}
              {series.map((values, i) => (
                <polyline
                  key={i}
                  points={values.map((v, j) => x(j + r.fork) + ',' + y(v)).join(' ')}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  stroke={colors[i]}
                  strokeWidth={active === i ? 3.5 : 2.6}
                  opacity={active === null || i === active ? 1 : 0.13}
                  strokeDasharray={['', '7 4', '2 5', '10 4 2 4'][i]}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <path d={`M${x(index)} 0v155`} stroke="#aaaac2" strokeDasharray="4 4" />
            </svg>
            {series.map((vals, i) => (
              <i
                key={i}
                style={{
                  left: x(index) / 10 + '%',
                  top: (y(vals[index - r.fork]) / 155) * 100 + '%',
                  background: colors[i],
                  opacity: active === null || active === i ? 1 : 0,
                }}
              />
            ))}
            <input
              type="range"
              aria-label="读取轨迹数据"
              min={r.fork}
              max={r.tick}
              value={index}
              onChange={(e) => mark(+e.target.value)}
              onPointerMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                mark(
                  Math.max(
                    r.fork,
                    Math.min(
                      r.tick,
                      r.fork + Math.round(((e.clientX - box.x) / box.width) * (r.config.duration - r.fork)),
                    ),
                  ),
                )
              }}
              onPointerLeave={() => mark(null)}
              onBlur={() => mark(null)}
            />
            <div className="sx-xaxis">
              {Array.from({ length: r.config.duration - r.fork + 1 }, (_, j) => {
                const t = j + r.fork
                return (
                  (j % Math.max(1, Math.ceil((r.config.duration - r.fork) / 8)) === 0 ||
                    t === r.config.duration) && (
                    <span key={t} style={{ left: x(t) / 10 + '%' }}>
                      {t}
                    </span>
                  )
                )
              })}
            </div>
          </div>
        </div>
        <div className="sx-curve-key">
          <small>
            {stamp(index)} · {metrics[metric]}
          </small>
          {series.map((values, i) => (
            <button
              key={i}
              style={colorStyle(colors[i])}
              aria-pressed={active === i}
              onClick={() => highlight(active === i ? null : i)}
            >
              <i />
              {r.rows[i].id} {r.rows[i].title}
              <b>{label(values[index - r.fork])}</b>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function Arm({ row, i, adopt }: { row: Report['rows'][number]; i: number; adopt: () => void }) {
  const { frame: f, delta: d } = row
  return (
    <section className="sx-card sx-arm" style={colorStyle(colors[i])}>
      <h2>
        <i>{row.id}</i>
        {row.title}
      </h2>
      <p>{row.id !== 'A' && !row.changed ? '起点已满足该规则，沿用原条件。' : row.detail}</p>
      <div className="sx-arm-count">
        <small>采取行动</small>
        <strong>
          {f.acting}
          <small> 人</small>
        </strong>
        {i !== 0 && <span>比 A {sign(d.acting)}</span>}
      </div>
      <div className="sx-line">
        <small>已知晓 / 未知晓</small>
        <b>
          {f.know} / {f.people.length - f.know}
        </b>
      </div>
      <div className="sx-line">
        <small>相信 / 不信却行动</small>
        <b>
          {f.affirm} / {f.doubtingAction}
        </b>
      </div>
      <div className="sx-line">
        <small>个人信念 / 群体预期</small>
        <b>
          {pc(f.belief, 1)} / {pc(f.expectation, 1)}
        </b>
      </div>
      <div className="sx-line">
        <small>平均信任</small>
        <b>{pc(f.meanTrust, 1)}</b>
      </div>
      <div className="sx-line">
        <small>组织 / 集体排斥</small>
        <b>
          {f.groups} / {f.groupExclusions}
        </b>
      </div>
      <div className="sx-line">
        <small>已遗忘消息</small>
        <b>{f.forgotten}</b>
      </div>
      <Action compact onClick={adopt}>
        查看世界 {row.id} <ArrowUpRight size={15} />
      </Action>
    </section>
  )
}

function Differences({
  r,
  jump,
  inspect,
}: {
  r: Report
  jump: (t: number) => void
  inspect: (i: number, person: number) => void
}) {
  return (
    <section className="sx-card sx-pad sx-stack">
      <div className="sx-line sx-wrap-row">
        <h2>
          <GitCompareArrows size={19} />
          关键差异
        </h2>
        <Exports
          items={[
            {
              label: '导出差异报告',
              onClick: () => saveFile(markdown(r), 'society.comparison.md', 'text/markdown'),
            },
            { label: '导出指标 CSV', onClick: () => saveFile(table(r), 'society.metrics.csv', 'text/csv') },
          ]}
        />
      </div>
      {r.rows.map(({ id, outcome, first, firstAction, turn, keyPeople, peak, peakCount }, i) => (
        <div className="sx-diff" key={id}>
          <b style={colorStyle(colors[i])}>{id}</b>
          <div>
            <strong>{outcome}</strong>
            <p>
              {r.tick > r.fork &&
                (peak.doubtingAction ? (
                  <>
                    不信却行动最多 {peak.doubtingAction} 人，首次出现在{' '}
                    <button className="sx-link" onClick={() => jump(peak.tick)}>
                      {stamp(peak.tick)}
                    </button>
                    。{peakCount > 0 && `共有 ${peakCount} 步全员如此。`}
                  </>
                ) : (
                  '分支后尚未出现不信却行动的情况。'
                ))}
              {turn && (
                <>
                  行动人数变化最大的一步为{' '}
                  <button className="sx-link" onClick={() => jump(turn.tick)}>
                    {stamp(turn.tick)}
                  </button>
                  ，变化 {sign(turn.shift)} 人。
                </>
              )}
            </p>
            {i !== 0 && (
              <p>
                {first ? (
                  <>
                    与 A 的首次分歧在{' '}
                    <button className="sx-link" onClick={() => jump(first.tick)}>
                      {stamp(first.tick)}
                    </button>
                    。
                    {firstAction ? (
                      <>
                        首次有 {firstAction.actions.length} 人在{' '}
                        <button className="sx-link" onClick={() => jump(firstAction.tick)}>
                          {stamp(firstAction.tick)}
                        </button>{' '}
                        做出不同行动。
                      </>
                    ) : (
                      '尚无行动差异。'
                    )}
                  </>
                ) : (
                  '尚未观察到个人信念、预期或行动差异。'
                )}
              </p>
            )}
          </div>
          {!!keyPeople.length && (
            <div className="sx-key">
              <small>与 A 行动不同的步数 · 最大信念差距</small>
              {keyPeople.slice(0, 3).map((p) => (
                <button
                  className="sx-link"
                  key={p.id}
                  aria-label={`查看世界 ${id} 的居民 ${p.name} ${p.steps} 步 · ${(p.beliefGap * 100).toFixed(1)} 个百分点`}
                  onClick={() => inspect(i, p.id)}
                >
                  {p.name} <ArrowUpRight size={14} />
                  <b>
                    {p.steps} 步 · {(p.beliefGap * 100).toFixed(1)} 个百分点
                  </b>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

export function Parallel({
  original,
  topic,
  initial,
  adopt,
  openTrial,
  save,
}: {
  original: Society
  topic: number
  initial: Comparison
  adopt: (c: Comparison, i: number, person?: number) => void
  openTrial: (c: Comparison) => void
  save: (b: Comparison) => void
}) {
  const earliest = original.issues[topic].opened
  const upper = Math.min(original.config.duration - 1, original.tick)
  const [fork, change] = useState(initial.fork)
  const [plan, select] = useState<Plan>(initial.plan)
  const [error, warn] = useState('')
  const [playing, play] = useState(false)
  const [batch, check] = useState(false)
  const c = initial
  const r = useMemo(() => report(c, topic), [c, topic])
  function commit(next: Comparison) {
    warn('')
    save(next)
  }
  function reset() {
    play(false)
    try {
      commit(launch(original, fork, plan))
    } catch (e) {
      warn((e as Error).message + '。可选择更早的分支起点。')
    }
  }
  function jump(t: number) {
    if (t >= r.tick) commit(progress(c, t))
    else commit(progress(launch(original, c.fork, c.plan), t))
  }
  const pending = plan !== c.plan || fork !== c.fork
  return (
    <div className="sx-stack sx-parallel">
      <section className="sx-card sx-design">
        <div className="sx-line sx-wrap-row">
          <h2>
            <GitBranch size={19} />
            平行世界
          </h2>
          <div className="sx-actions sx-wrap-row">
            <label>
              对照方案
              <select
                aria-label="对照方案"
                value={plan}
                onChange={(e) => {
                  play(false)
                  select(e.target.value as Plan)
                }}
              >
                {Object.entries(plans).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              分支起点
              <select
                aria-label="分支起点"
                value={fork}
                onChange={(e) => {
                  play(false)
                  change(+e.target.value)
                }}
              >
                {Array.from({ length: upper - earliest + 1 }, (_, i) => (
                  <option key={i} value={earliest + i}>
                    {stamp(earliest + i)}
                  </option>
                ))}
              </select>
            </label>
            <Action solid icon={RotateCcw} onClick={reset}>
              重建四个世界
            </Action>
            <Action
              icon={ChartColumn}
              onClick={() => {
                play(false)
                check(true)
              }}
            >
              批量复核
            </Action>
          </div>
        </div>
        <p>
          “{r.claim}” · 统计选择“{r.yes}”的人数 · {plans[c.plan]} · {stamp(c.fork)} 分支 ·{' '}
          {r.tick === r.config.duration ? '已运行至结束' : '当前 ' + stamp(r.tick)}
        </p>
        {pending && <p className="sx-pending">设置已经更改，请重建四个世界以应用新条件。</p>}
        {error && <Message error>{error}</Message>}
      </section>
      <div className="sx-arms">
        {r.rows.map((row, i) => (
          <Arm row={row} i={i} key={i} adopt={() => adopt(c, i)} />
        ))}
      </div>
      <Timebar
        tick={r.tick}
        duration={r.config.duration}
        min={c.fork}
        to={jump}
        play={play}
        playing={playing}
        parallel
        side={
          <Exports
            items={[
              {
                label: '导出对照回放',
                onClick: () => saveFile(saveComparison({ ...c, topic }), 'society.comparison.json'),
              },
            ]}
          />
        }
      />
      <Curves comparison={c} r={r} />
      <Differences
        r={r}
        inspect={(i, id) => adopt(c, i, id)}
        jump={(t) => {
          play(false)
          jump(t)
        }}
      />
      {batch && (
        <Batch
          w={original}
          plan={plan}
          close={() => check(false)}
          open={(c) => {
            check(false)
            change(c.fork)
            select(c.plan)
            warn('')
            openTrial(c)
          }}
        />
      )}
    </div>
  )
}
