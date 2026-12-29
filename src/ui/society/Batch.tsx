import { useEffect, useMemo, useRef, useState } from 'react'
import { ChartColumn, Play } from 'lucide-react'
import { plans, sign, type Comparison, type Plan } from '../../society/parallel.ts'
import { scenarios } from '../../society/scenarios.ts'
import { playTrial, summarize, type Trial } from '../../society/study.ts'
import { highlight, pairedCSV } from '../../society/study-report.ts'
import type { Society } from '../../society/types.ts'
import { Modal, saveFile } from '../common.tsx'
import { Action, Exports, Message, pc } from './controls.tsx'
import WorkerFactory from './sweep-worker.ts?worker&inline'

export function Batch({
  w,
  plan,
  close,
  open,
}: {
  w: Society
  plan: Plan
  close: () => void
  open: (c: Comparison) => void
}) {
  const [completed, set] = useState(0)
  const [running, start] = useState(false)
  const [error, warn] = useState('')
  const [data, load] = useState<Trial[]>([])
  const worker = useRef<Worker | null>(null)
  const summary = useMemo(() => (data.length ? summarize(data) : null), [data])
  function stop() {
    worker.current?.terminate()
    worker.current = null
    start(false)
  }
  useEffect(() => () => worker.current?.terminate(), [])
  function fail(message: string) {
    stop()
    warn(message)
  }
  function run() {
    try {
      set(0)
      warn('')
      const agent = new WorkerFactory()
      worker.current = agent
      start(true)
      agent.onmessage = ({ data }) => {
        if (data.error) fail(data.error)
        else if (data.rows) {
          load(data.rows)
          stop()
        } else set(data.completed)
      }
      agent.onerror = () => fail('浏览器无法执行后台计算。可在命令行运行 npm run society。')
      agent.postMessage({ config: { ...w.config, rules: w.rules }, plan })
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <Modal wide title="批量复核" close={close}>
      <div className="sx-stack sx-pad">
        <h3>
          <ChartColumn size={18} />
          {scenarios[w.config.scenario].title} · {plans[plan]}
        </h3>
        <p className="sx-prose">
          按当前世界的初始剧本和现行规则，从第 0 步运行 100 组四世界对照。每个种子共享相同起点，运行{' '}
          {w.config.duration} 步，每组 {w.people.length} 人。共 400 个世界。
        </p>
        <Message>
          种子固定为 0–99。批量复核只统计初始议题，不重演后来添加的事件、玩家操作或干预时间。
          {w.config.audience === 'neighbors' ? '首发仅限发言人及其联系人。' : ''}
          {w.issues.length > 1 ? '当前有多个议题。' : ''}
        </Message>
        {!summary && !running && (
          <Action solid icon={Play} onClick={run}>
            运行 100 组
          </Action>
        )}
        {running && (
          <>
            <div className="sx-line">
              <b>已完成 {completed} / 100 组</b>
              <Action compact onClick={stop}>
                停止计算
              </Action>
            </div>
            <progress value={completed} max={100} aria-label="批量复核进度" />
          </>
        )}
        {error && <Message error>{error}</Message>}
        {summary && (
          <>
            <h3>100 组已完成</h3>
            {highlight(summary) && <Message>{highlight(summary)}</Message>}
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead>
                  <tr>
                    <th>条件</th>
                    <th>曾全员</th>
                    <th>末步全员</th>
                    <th>末步知晓人数</th>
                    <th>不信却行动</th>
                    <th>Δ 百分点</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.lanes.map((l) => (
                    <tr key={l.id}>
                      <td>
                        {l.id} {l.title}
                      </td>
                      <td>{l.ever}</td>
                      <td>{l.finalAll}</td>
                      <td>{l.know.mean.toFixed(2)}</td>
                      <td>{pc(l.gap.mean, 2)}</td>
                      <td>{sign(Number((l.difference.mean * 100).toFixed(2)))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="sx-prose">
              前两列统计出现全员不信却行动的实验组数。知晓人数取末步平均值。占比的分母是全部居民与步数的乘积，差值均与同种子的
              A 比较。
            </p>
            <h3>{summary.metric}</h3>
            <div className="sx-numbers">
              {summary.lanes.map((l) => (
                <div key={l.id}>
                  <b>{l.event.mean.toFixed(3)}</b>
                  <small>世界 {l.id}</small>
                </div>
              ))}
            </div>
            <Exports
              items={[
                {
                  label: '导出配对 CSV',
                  onClick: () => saveFile(pairedCSV(data), 'society.pairs.csv', 'text/csv'),
                },
                {
                  label: '导出统计 JSON',
                  onClick: () =>
                    saveFile(
                      JSON.stringify({ ...summary, seeds: data.map((row) => row.seed) }, null, 2),
                      'society.summary.json',
                    ),
                },
              ]}
            />
            <ReplaySeed data={data} open={open} />
          </>
        )}
        <small>这里的差异来自模型设定，仅用于比较模拟结果。</small>
      </div>
    </Modal>
  )
}
function ReplaySeed({ data, open }: { data: Trial[]; open: (c: Comparison) => void }) {
  const [arm, choose] = useState(0)
  const [filter, filterBy] = useState('all')
  const [seed, select] = useState(data[0].seed)
  const [error, warn] = useState('')
  const rows = data.filter((row) => {
    const lane = row.lanes[arm]
    switch (filter) {
      case 'transient':
        return lane.ever && !lane.finalAll
      case 'final':
        return lane.finalAll
      case 'absent':
        return !lane.ever
      case 'differs':
        return row.lanes.some((l) => l.acting !== row.lanes[0].acting)
      default:
        return true
    }
  })
  const picked = rows.find((r) => r.seed === seed) ?? rows[0]
  function replay() {
    try {
      open(playTrial(picked))
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <section className="sx-seed-replay sx-stack sx-form" aria-label="复盘单个种子">
      <div className="sx-line">
        <h3>复盘单个种子</h3>
        <small>符合条件 {rows.length} 组</small>
      </div>
      <div className="sx-seed-filters">
        <label>
          筛选分支
          <select value={arm} onChange={(e) => choose(+e.target.value)}>
            {data[0].lanes.map(({ id, title }, i) => (
              <option key={id} value={i}>
                {id} {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          按全员现象筛选
          <select value={filter} onChange={(e) => filterBy(e.target.value)}>
            <option value="all">全部结果</option>
            <option value="transient">曾全员，末步消退</option>
            <option value="final">末步仍全员</option>
            <option value="absent">从未全员</option>
            <option value="differs">分支间末步行动人数不同</option>
          </select>
        </label>
        <label>
          回放种子
          <select disabled={!picked} value={picked?.seed ?? ''} onChange={(e) => select(+e.target.value)}>
            {rows.map(({ seed }) => (
              <option key={seed} value={seed}>
                {seed}
              </option>
            ))}
          </select>
        </label>
      </div>
      {picked ? (
        <div className="sx-line sx-wrap-row">
          <p className="sx-prose">
            世界 {picked.lanes[arm].id} 不信却行动的峰值 {picked.lanes[arm].peak} 人，末步{' '}
            {picked.lanes[arm].doubtingAction} 人。
          </p>
          <Action solid compact icon={Play} onClick={replay}>
            回放种子 {picked.seed}
          </Action>
        </div>
      ) : (
        <small>没有匹配的种子。可切换分支或查看全部结果。</small>
      )}
      <small>回放会重新核对四个分支。当前世界会保留在存档中，批量结果可先导出。</small>
      {error && <Message error>{error}</Message>}
    </section>
  )
}
