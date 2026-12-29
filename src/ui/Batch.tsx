import { useEffect, useMemo, useRef, useState } from 'react'
import { Blocks, Check, Download, FileUp, Route, X, GitCompareArrows } from 'lucide-react'
import {
  conditions,
  parseScenario,
  portableScenario,
  scenarioFile,
  type Scenario,
  type StudyLink,
} from '../conditions.ts'
import { pairedExperiment, type Pair } from '../core/experiment.ts'
import { arms, reseed, rerunnable, rowFor, summarize, type Row, type Summary } from '../core/batch.ts'
import { differences } from '../core/metrics.ts'
import { observationFor } from '../core/observation.ts'
import { journal } from '../core/snapshot.ts'
import { audienceLabel } from './Audience.tsx'
import type { Entry, World } from '../core/types.ts'
import { Select, pct, tickText, saveFile, download, ruleNames } from './common.tsx'

type Props = {
  study?: StudyLink
  savePair: (pair: Pair, topic: number, phrase: string, exactImpact?: boolean) => void
  ends: World[]
  topics: number[]
  phrase: string
  exactImpact?: boolean
  close: () => void
  trace: (world: World, id: number, entry?: Entry) => void
}
const presets = conditions()
type Job = { pair: Pair; leftTopic: number; rightTopic: number; phrase: string; exactImpact?: boolean }
type Progress = { job: Job; done: number; error?: string; result?: Summary & { runs: Row[] } }
const legend = { neither: '均未出现', a: '只有 A', b: '只有 B', both: '均出现' }
const outcome = (r: Row) =>
  r.baseline.hit ? (r.relaxed.hit ? 'both' : 'a') : r.relaxed.hit ? 'b' : 'neither'

function useSweep(job: Job) {
  const [state, setState] = useState<Progress>({ job, done: 0 })
  useEffect(() => {
    let frame = 0
    const runs: Row[] = []
    const fail = (e: unknown) =>
      setState({ job, done: runs.length, error: e instanceof Error ? e.message : '无法运行这组实验' })
    // Break at a frame budget rather than monopolizing the UI for all 200 simulations.
    function chunk() {
      try {
        const start = performance.now()
        do {
          const pair = reseed(job.pair, runs.length)
          runs.push(rowFor(pair, job))
        } while (runs.length < 100 && performance.now() - start < 12)
        if (runs.length === 100) {
          setState({ job, done: runs.length, result: { ...summarize(runs), runs } })
        } else {
          setState({ job, done: runs.length })
          frame = requestAnimationFrame(chunk)
        }
      } catch (e) {
        fail(e)
      }
    }
    try {
      rerunnable(job.pair)
      if (job.leftTopic !== job.rightTopic || !job.pair.baseline.topics[job.leftTopic])
        throw new Error('请先在两侧选择同一条已投放的事件')
      frame = requestAnimationFrame(chunk)
    } catch (e) {
      fail(e)
    }
    return () => cancelAnimationFrame(frame)
  }, [job])
  return state.job === job ? state : ({ job, done: 0 } as Progress)
}

function SummaryTable({ data }: { data: Summary }) {
  const labels = ['新增命中', '再次传递', '终局保留', '平均失真率', '平均到达率', '平均版本数']
  const a = data.baseline,
    b = data.relaxed
  const results = [a, b].map((s) => [
    s.hits + ' / 100',
    s.relayed + ' / 100',
    s.retained + ' / 100',
    pct(s.meanDistortion, 2),
    pct(s.meanReach, 2),
    s.meanVersions.toFixed(2),
  ])
  return (
    <table className="sweep-summary">
      <thead>
        <tr>
          <th>按世界统计</th>
          <th>A 分支</th>
          <th>B 分支</th>
        </tr>
      </thead>
      <tbody>
        {labels.map((label, i) => (
          <tr key={label}>
            <th>{label}</th>
            <td>{results[0][i]}</td>
            <td>{results[1][i]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Diagnostics({ data }: { data: Summary }) {
  const { baseline: a, relaxed: b, paired: p } = data
  const stages = [
    ['范围扩大', a.expanded, b.expanded],
    ['推断进入候选', a.considered, b.considered],
    ['实际后果推断', a.inferred, b.inferred],
    ['自定义替换直接命中', a.directCustom, b.directCustom],
  ]
  const counts = new Map<string, [number, number]>()
  for (const [i, arm] of [a, b].entries()) {
    for (const row of arm.newImpacts) {
      const value = counts.get(row.text) ?? [0, 0]
      value[i] = row.worlds
      counts.set(row.text, value)
    }
  }
  const impacts = [...counts].sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1])
  return (
    <details className="sweep-analysis">
      <summary>查看演化过程与新说法</summary>
      <p className="note">
        100 对实验中，B 失真率更高的有 {p.distortionHigher} 对，持平 {p.distortionEqual} 对，更低{' '}
        {p.distortionLower} 对。每一行按世界去重，一个世界可以产生多种说法。
      </p>
      <div className="sweep-mechanisms">
        <table aria-label="演化过程">
          <thead>
            <tr>
              <th>演化过程</th>
              <th>A</th>
              <th>B</th>
            </tr>
          </thead>
          <tbody>
            {stages.map(([label, x, y]) => (
              <tr key={label}>
                <th>{label}</th>
                <td>{x}</td>
                <td>{y}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table aria-label="新影响分布">
          <thead>
            <tr>
              <th>新增影响{impacts.length > 8 ? ' · 前 8 项' : ''}</th>
              <th>A</th>
              <th>B</th>
            </tr>
          </thead>
          <tbody>
            {impacts.length ? (
              impacts.slice(0, 8).map(([text, [x, y]]) => (
                <tr key={text}>
                  <th>{text}</th>
                  <td>{x}</td>
                  <td>{y}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={3}>影响槽位未出现新说法</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="note">
        推断进入候选表示居民决定改写时，场地中断与个人日程匹配。实际采用哪种改写还取决于候选权重与抽样值。新增影响不计省略或仅改变修饰词的版本。
      </p>
    </details>
  )
}

function Sample({
  row,
  job,
  trace,
  savePair,
}: {
  row: Row
  job: Job
  trace: Props['trace']
  savePair: Props['savePair']
}) {
  const pair = useMemo(() => reseed(job.pair, row.seed), [row.seed, job])
  return (
    <section className="sample-detail">
      <h3>
        种子 {row.seed}
        <small>{legend[outcome(row)]}</small>
      </h3>
      {arms.map((key, i) => {
        const result = row[key],
          world = pair[key],
          side = i ? 'B' : 'A'
        const hit = result.first
        const details = () => {
          if (hit)
            trace(
              world,
              hit.message,
              world.log.find((e) => e.outputs.includes(hit.message)),
            )
        }
        return (
          <div className="sample" key={side}>
            <div>
              <b>{side}</b>
              <strong>失真 {pct(result.distortion, 2)}</strong>
              <span>到达 {pct(result.reach)}</span>
              <button
                className="icon-btn"
                title={'下载 ' + side + ' 快照'}
                aria-label={'下载 ' + side + ' 快照'}
                onClick={() => download(world)}
              >
                <Download size={15} />
              </button>
            </div>
            {hit ? (
              <>
                <p>
                  {tickText(hit.tick)} · {hit.name} · {hit.audience} 人收到 · {hit.retained} 人保留
                  {hit.origin === 'custom' ? ' · 自定义替换' : ''}
                </p>
                <p className="sample-quote">{hit.trace.at(-1)?.text}</p>
                <button className="text-btn accent" onClick={details}>
                  <Route />
                  追溯 {side} 分支
                </button>
              </>
            ) : (
              <p>
                {result.initial
                  ? '投放时已有，未计作新增'
                  : result.newImpacts.length
                    ? '新增影响 · ' + result.newImpacts[0]
                    : '未出现目标说法'}
              </p>
            )}
          </div>
        )
      })}
      <button
        className="btn save-pair"
        onClick={() => savePair(pair, job.leftTopic, job.phrase, job.exactImpact)}
      >
        <GitCompareArrows size={15} />
        保存这组并对照
      </button>
    </section>
  )
}

export function Batch({ ends, topics, phrase, exactImpact, close, trace, study, savePair }: Props) {
  const [preset, setPreset] = useState(study?.id ?? 'selected')
  const [imported, setImported] = useState<Scenario>()
  const [issue, setIssue] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  async function load(file: File) {
    try {
      if (file.size > 256 * 1024) throw new Error('场景文件上限为 256 KB')
      const scene = parseScenario(await file.text())
      setImported(scene)
      setPreset('file')
      setIssue('')
    } catch (e) {
      setIssue(
        e instanceof SyntaxError
          ? '请选择有效的场景 JSON 文件'
          : e instanceof Error
            ? e.message
            : '场景载入失败',
      )
    }
    if (fileInput.current) fileInput.current.value = ''
  }
  const job = useMemo<Job>(() => {
    const scenario = preset === 'file' ? imported : presets.find((p) => p.id === preset)
    if (scenario)
      return {
        pair: pairedExperiment(scenario.spec, scenario.spec.config?.seed ?? 0),
        leftTopic: 0,
        rightTopic: 0,
        phrase: scenario.phrase ?? '',
        exactImpact: scenario.exactImpact,
      }
    return {
      pair: { baseline: ends[0], relaxed: ends[1] },
      leftTopic: topics[0],
      rightTopic: topics[1],
      phrase,
      exactImpact,
    }
  }, [ends, topics, phrase, exactImpact, preset, imported])
  const { pair } = job
  const { done, error, result } = useSweep(job)
  const [picked, select] = useState<{ job: Job; seed: number } | null>(() =>
    study?.seed !== undefined ? { job, seed: study.seed } : null,
  )
  const observation = observationFor(pair.baseline, job.leftTopic, job.phrase, job.exactImpact)
  const sample =
    result &&
    (picked?.job === job
      ? result.runs[picked.seed]
      : (result.runs.find((row) => row.baseline.hit || row.relaxed.hit) ?? result.runs[0]))
  const diff = useMemo(() => differences(pair.baseline, pair.relaxed), [pair])
  const portable = useMemo(
    () => portableScenario(pair, job.phrase, job.exactImpact),
    [pair, job.phrase, job.exactImpact],
  )
  const changes = [...diff.rules, ...diff.earlierRules]
  const save = () => {
    if (result)
      saveFile(
        JSON.stringify(
          {
            condition: preset,
            journals: arms.map((k) => journal(pair[k])),
            topic: job.leftTopic,
            observation,
            ...result,
          },
          null,
          2,
        ),
        'sensitivity.json',
      )
  }
  const scope = pair.baseline.config.agenda ?? []
  return (
    <section aria-label="批量对照" className="card sweep-panel">
      <div className="sweep-heading">
        <h2>
          <Blocks size={18} />
          批量对照
        </h2>
        <Select
          value={preset}
          label="实验条件"
          onChange={(id) => {
            setIssue('')
            setPreset(id)
          }}
        >
          <option value="selected">当前双分支</option>
          {imported && <option value="file">导入 · {imported.spec.config?.name ?? '自定义场景'}</option>}
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              预设 · {p.title}
            </option>
          ))}
        </Select>
        <span className="sweep-progress">
          {result && <Check size={15} />}
          {done} / 100
        </span>
        <button className="text-btn accent" disabled={!result} onClick={save}>
          <Download />
          导出批量结果
        </button>
        <button className="icon-btn" aria-label="关闭批量对照" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p className="note sweep-rule">
        种子 0–99 · 追踪“{observation.phrase}” · 篡改倾向 A {pct(pair.baseline.rules.mutation, 0)} / B{' '}
        {pct(pair.relaxed.rules.mutation, 0)} ·{' '}
        {scope.length
          ? '日程 ' + scope.length + ' 项 · ' + audienceLabel(pair.baseline.config)
          : '无公开日程'}
        {job.exactImpact ? ' · 影响完整匹配' : ''}
      </p>
      {preset !== 'selected' && (
        <p className="note">
          独立运行{preset === 'file' ? pair.baseline.config.name : '预设'}，下方分支保持原进度。
          {pair.baseline.topics[0]?.text}
        </p>
      )}
      <details className="sweep-context">
        <summary>实验条件与场景文件</summary>
        <div className="scene-actions">
          <button className="text-btn accent" onClick={() => fileInput.current?.click()}>
            <FileUp />
            导入场景
          </button>
          <input
            hidden
            type="file"
            accept=".json,application/json"
            ref={fileInput}
            aria-label="选择场景文件"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void load(file)
            }}
          />
          {portable && (
            <button
              className="text-btn"
              onClick={() => saveFile(JSON.stringify(scenarioFile(portable), null, 2), 'scenario.json')}
            >
              <Download />
              导出场景
            </button>
          )}
        </div>
        {issue && (
          <p className="error" role="alert">
            {issue}
          </p>
        )}
        <p>
          可导入命令行使用的场景 JSON，批量实验使用种子 0–99。
          {!portable ? '场景文件仅支持起点投放单条事件、只调整篡改倾向的分支。' : ''}
        </p>
        <p>
          {changes.length ? '两组规则差异为' + changes.map((k) => ruleNames[k]).join('、') : '两组规则相同'}
          。后果推断权重 A {pair.baseline.rules.evolution.weights.consequence} / B{' '}
          {pair.relaxed.rules.evolution.weights.consequence}。
        </p>
        {scope.map((a, i) => (
          <p key={i}>
            {a.time} · {a.venue} · {a.organizer} · {a.activity}
          </p>
        ))}
      </details>
      {error ? (
        <p className="error" role="alert">
          {error}。也可以选择独立预设。
        </p>
      ) : !result || !sample ? (
        <div className="sweep-running">
          <progress value={done} max={100} />
          正在复跑相同的 100 对种子
        </div>
      ) : (
        <>
          <div className="sweep-body">
            <SummaryTable data={result} />
            <div className="seed-view">
              <div className="seed-key">
                {(['neither', 'a', 'b', 'both'] as const).map((k) => (
                  <span key={k}>
                    <i className={'seed-' + k} />
                    {legend[k]} {result.paired[k === 'a' ? 'onlyA' : k === 'b' ? 'onlyB' : k]}
                  </span>
                ))}
              </div>
              <div className="seed-matrix">
                {result.runs.map((row) => (
                  <button
                    key={row.seed}
                    className={'seed-' + outcome(row)}
                    aria-label={'种子 ' + row.seed + '，' + legend[outcome(row)]}
                    aria-pressed={row.seed === sample.seed}
                    onClick={() => select({ job, seed: row.seed })}
                  >
                    {row.seed}
                  </button>
                ))}
              </div>
            </div>
            <Sample row={sample} job={job} trace={trace} savePair={savePair} />
          </div>
          <Diagnostics data={result} />
          <p className="note sweep-foot">
            点击种子查看单组结果。原文已有的说法不计新增。再传指收件人继续传递，终局保留指至少一人的记忆中仍有该说法。
            {observation.mode === 'novel' ? '人数覆盖所有新增事件或影响，示例显示首条。' : ''}
            {result.baseline.directCustom + result.relaxed.directCustom > 0
              ? '本组含自定义替换直接产生的命中。'
              : ''}
          </p>
        </>
      )}
    </section>
  )
}
