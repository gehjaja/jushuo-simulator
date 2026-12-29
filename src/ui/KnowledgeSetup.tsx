import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Download, FileUp, GitBranch, ChevronDown } from 'lucide-react'
import parallel from '../../experiments/parallel-sources.json'
import { arms } from '../core/batch.ts'
import type { World } from '../core/types.ts'
import { parseEvent, fields } from '../core/slots.ts'
import type { Experiment } from '../core/experiment.ts'
import { configure, inRange, validateRules, residentName } from '../core/world.ts'
import { conditions, parseScenario } from '../conditions.ts'
import { designCells, prepare, type Design } from '../coverage.ts'
import type { KnowledgeSummary } from '../coverage-run.ts'
import { createStudy, type CustomStudy, type StudyJob, type StudyUpdate } from '../custom-study.ts'
import StudyWorker from './knowledge-worker.ts?worker&inline'
import { AgendaEditor } from './Evolution.tsx'
import { slotNames } from './Forms.tsx'
import { saveFile, Select } from './common.tsx'

const presets = conditions()
const concurrent = parseScenario(JSON.stringify(parallel)).spec
function draft(spec: Experiment) {
  const config = configure(spec.config ?? {})
  const message = parseEvent(spec.event)
  return {
    spec,
    agenda: config.agenda ?? [],
    message,
    manualText: message.text.length > 500,
    source: spec.source ?? 0,
  }
}

function fromWorld(world: World, topic: number): Experiment {
  return {
    config: world.config,
    event: world.topics[topic] ?? '',
    source: world.topics[topic]?.source,
    rules: world.rules,
  }
}

function runCustom(
  job: StudyJob,
  progress: (n: number) => void,
  done: (result: CustomStudy) => void,
  fail: (error: unknown) => void,
) {
  let worker: Worker | undefined
  let frame = 0
  let active = true
  function stop() {
    active = false
    worker?.terminate()
    worker = undefined
    cancelAnimationFrame(frame)
  }
  function receive(update: StudyUpdate) {
    if (!active) return
    if (update.kind === 'progress') return progress(update.completed)
    stop()
    if (update.kind === 'finished') done(update.result)
    else fail(new Error(update.message))
  }
  // A restricted browser may block blob workers, including in a saved HTML file.
  function fallback() {
    if (!active || frame) return
    worker?.terminate()
    worker = undefined
    const advance = createStudy(job)
    function next() {
      receive(advance(10))
      if (active) frame = requestAnimationFrame(next)
    }
    frame = requestAnimationFrame(next)
  }
  try {
    worker = new StudyWorker({ name: '知情实验' })
    worker.onmessage = ({ data }: MessageEvent<StudyUpdate>) => {
      if (worker) receive(data)
    }
    worker.onerror = (event) => {
      event.preventDefault()
      fallback()
    }
    worker.onmessageerror = fallback
    worker.postMessage(job)
  } catch {
    fallback()
  }
  return stop
}

type Props = { world: World; topic: number; finish: (result: CustomStudy) => void; close: () => void }
export function KnowledgeSetup({ world, topic, finish, close }: Props) {
  const current = !!world.topics[topic]
  const initial = current && world.config.agenda?.length ? 'current' : 'agenda'
  const [source, setSource] = useState(initial)
  const [data, setData] = useState(() =>
    draft(initial === 'current' ? fromWorld(world, topic) : presets[1].spec),
  )
  const [upload, setUpload] = useState<Experiment>()
  const [focus, setFocus] = useState(0)
  const [response, setResponse] = useState(0)
  const [start, setStart] = useState('0')
  const [count, setCount] = useState('100')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])
  const { spec, agenda, message } = data
  const rules = validateRules(spec.rules ?? {})
  const population = configure(spec.config ?? {}).population
  const verbs = rules.evolution.responses
  const item = agenda[focus]
  const claim = item ? item.organizer + verbs[response] + item.activity : ''
  function load(id: string, experiment: Experiment) {
    setData(draft(experiment))
    setFocus(0)
    setResponse(0)
    setSource(id)
    setError('')
  }
  function fail(e: unknown) {
    setProgress(null)
    setError(
      e instanceof SyntaxError ? '请检查场景 JSON 格式' : e instanceof Error ? e.message : '无法运行实验',
    )
  }
  async function importFile(file: File) {
    try {
      if (file.size > 256 * 1024) throw new Error('场景文件上限为 256 KB')
      const config = parseScenario(await file.text()).spec
      load('file', config)
      setUpload(config)
    } catch (e) {
      fail(e)
    }
    if (input.current) input.current.value = ''
  }
  function run(e: FormEvent) {
    e.preventDefault()
    if (progress !== null) return
    try {
      const size = inRange(Number(count), 1, 1000)
      const seed = inRange(Number(start), 0, 4294967296 - size)
      const { knowledge: _ignored, ...context } = spec.config ?? {}
      const design = prepare(
        { ...spec, config: { ...context, agenda }, event: message, source: data.source },
        focus,
        response,
      )
      setProgress(0)
      setError('')
      stop.current = runCustom({ design, start: seed, count: size }, setProgress, finish, fail)
    } catch (e) {
      fail(e)
    }
  }
  function cancel() {
    stop.current?.()
    setProgress(null)
  }
  if (progress !== null)
    return (
      <div className="panel-body kn-progress" role="status">
        <h3>正在运行 {count} 组种子</h3>
        <progress value={progress} max={Number(count) * designCells.length} />
        <p className="note">
          已完成 {progress} / {Number(count) * designCells.length} 对。中止会保留上次完整结果。
        </p>
        <button className="btn" onClick={cancel}>
          停止实验
        </button>
      </div>
    )
  return (
    <form onSubmit={run} className="kn-setup">
      <div className="form-body">
        <div className="kn-row">
          <Select
            label="实验场景"
            value={source}
            onChange={(key) =>
              load(
                key,
                key === 'current'
                  ? fromWorld(world, topic)
                  : key === 'file'
                    ? upload!
                    : key === 'parallel'
                      ? concurrent
                      : presets.find((p) => p.id === key)!.spec,
              )
            }
          >
            {current && <option value="current">当前世界 · {world.config.name}</option>}
            <option value="agenda">校园 · 天文社</option>
            <option value="transfer">文化馆 · 绘画展</option>
            <option value="parallel">渡口 · 多源推断测试</option>
            {upload && <option value="file">导入 · {upload.config?.name ?? '自定义场景'}</option>}
          </Select>
          <button className="text-btn accent" type="button" onClick={() => input.current?.click()}>
            <FileUp />
            导入场景
          </button>
          <input
            type="file"
            hidden
            aria-label="导入知情实验场景"
            accept=".json,application/json"
            ref={input}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void importFile(file)
            }}
          />
        </div>
        <p className="note">
          只取一条事件在起点投放，按七档比例重新分配日程。观察目标由下方活动和处置词组成。现有世界、进度与场景文件保持不变。
        </p>
        {source === 'parallel' && (
          <p className="callout">
            该测试使用全连接网络，只启用一条后果推断规则，用于检查是否存在多个独立来源。
          </p>
        )}
        <label>
          事件原文
          <textarea
            required
            maxLength={data.manualText ? 3000 : 500}
            value={message.text}
            onChange={(e) => {
              const raw = e.target.value
              if (data.manualText) {
                setData({ ...data, message: { ...message, text: raw } })
                return
              }
              try {
                setData({ ...data, message: parseEvent(raw) })
              } catch {
                setData({
                  ...data,
                  message: { event: '', time: '', location: '', impact: '', text: raw, modifiers: [] },
                })
              }
            }}
          />
        </label>
        <div className="form-grid">
          {fields.map((key) => (
            <label key={key}>
              {slotNames[key]}
              <input
                required
                maxLength={500}
                value={message[key]}
                onChange={(e) => setData({ ...data, message: { ...message, [key]: e.target.value } })}
              />
            </label>
          ))}
        </div>
        <p className="note">
          {data.manualText
            ? '已载入长原文。编辑原文会保留四个槽位，需要时请手动修改。'
            : '修改原文会重新解析四个槽位。请核对时间与地点，尤其是自定义场地。'}
          所有知情条件共用此处的输入。
        </p>
        <AgendaEditor
          items={agenda}
          change={(items, removed) => {
            setData({ ...data, agenda: items })
            setFocus(
              !items.length || removed === focus
                ? 0
                : removed !== undefined && removed < focus
                  ? focus - 1
                  : focus,
            )
          }}
        />
        {item && (
          <div className="form-grid">
            <label>
              观察活动
              <Select value={focus} label="观察活动" onChange={(s) => setFocus(+s)}>
                {agenda.map((a, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {a.activity}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              处置词
              <Select value={response} label="处置词" onChange={(s) => setResponse(+s)}>
                {verbs.map((word, i) => (
                  <option key={i} value={i}>
                    {word}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        )}
        <details className="rule-editor">
          <summary>
            <GitBranch size={16} />
            <b>实验分支与事件源</b>
            <small>{population} 人</small>
            <ChevronDown size={16} />
          </summary>
          <div className="edit-content">
            <label>
              事件源
              <Select
                value={data.source}
                label="知情实验事件源"
                onChange={(id) => setData({ ...data, source: +id })}
              >
                {Array.from({ length: population }, (_, id) => (
                  <option value={id} key={id}>
                    {residentName(id)}
                  </option>
                ))}
              </Select>
            </label>
            {arms.map((key, i) => {
              const label = (i ? 'B' : 'A') + ' 篡改倾向'
              const percent = Number(((i ? (spec.mutationB ?? 0.8) : rules.mutation) * 100).toFixed(2))
              return (
                <label key={key} className="range-field">
                  <span>
                    {label}
                    <b>{percent}%</b>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step="any"
                    aria-label={label}
                    value={percent}
                    onChange={(e) => {
                      const value = Math.round(Number(e.target.value)) / 100
                      setData({
                        ...data,
                        spec: i
                          ? { ...spec, mutationB: value }
                          : { ...spec, rules: { ...spec.rules, mutation: value } },
                      })
                    }}
                  />
                </label>
              )
            })}
            <p className="note">
              两侧使用相同的其余规则。
              {rules.mutation === (spec.mutationB ?? 0.8)
                ? '当前两侧相同，可用于检验确定性回放。'
                : '这里只改变转述时的基础篡改概率。'}
            </p>
          </div>
        </details>
        {rules.evolution.substitutions.length > 0 && (
          <div className="edit-box">
            <p className="note">
              当前有 {rules.evolution.substitutions.length}{' '}
              条自定义替换。为了按日程追溯推断来源，请先在本轮实验中移除这些替换。原世界不受影响。
            </p>
            <button
              type="button"
              className="text-btn accent"
              onClick={() =>
                setData({
                  ...data,
                  spec: {
                    ...spec,
                    rules: { ...rules, evolution: { ...rules.evolution, substitutions: [] } },
                  },
                })
              }
            >
              仅本轮移除自定义替换
            </button>
          </div>
        )}
        <div className="form-grid">
          <label>
            起始种子
            <input
              required
              type="number"
              min={0}
              max={4294967295}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            种子数量
            <input
              required
              type="number"
              min={1}
              max={1000}
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
        </div>
        <div className="subpanel">
          <p>
            观察说法　<strong>{item ? claim : '请先添加日程'}</strong>
          </p>
          <p>
            篡改倾向 A {Number((rules.mutation * 100).toFixed(2))}% · B{' '}
            {Number(((spec.mutationB ?? 0.8) * 100).toFixed(2))}% · 共 {Number(count) * designCells.length} 对
          </p>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
      <footer>
        <button type="button" className="btn" onClick={close}>
          取消
        </button>
        <button className="btn primary" disabled={!item || !!rules.evolution.substitutions.length}>
          开始实验
        </button>
      </footer>
    </form>
  )
}

export function Exports({ report, design, csv }: { report: KnowledgeSummary; design: Design; csv?: string }) {
  const { custom } = report.series
  return (
    <div className="panel-body kn-info">
      <button
        className="btn"
        onClick={() => saveFile(JSON.stringify(report, null, 2) + '\n', 'summary.json')}
      >
        <Download size={16} />
        汇总 JSON
      </button>
      <p className="note">所有比例的计数、配对差异、区间和命中种子。{custom ? '' : '含留出组和复核组。'}</p>
      <button
        className="btn"
        onClick={() => saveFile(JSON.stringify(design.spec, null, 2) + '\n', 'scenario.json')}
      >
        <Download size={16} />
        场景 JSON
      </button>
      <p className="note">含投放、世界设置、原始日程与分支参数。观察目标不写入场景。</p>
      {csv && (
        <button className="btn" onClick={() => saveFile(csv, 'pairs.csv', 'text/csv;charset=utf-8')}>
          <Download size={16} />
          逐对 CSV
        </button>
      )}
      <h3>命令行复现</h3>
      <code>
        {custom
          ? 'npm run knowledge -- --scenario scenario.json --start ' +
            custom.start +
            ' --count ' +
            custom.count +
            ' --activity ' +
            design.focus +
            ' --response ' +
            design.response
          : 'npm run knowledge'}
      </code>
      <p className="note">
        命令行另生成逐对 CSV、逐跳证据和干预快照。顶部“导出快照”可保存当前复盘的单个分支。
      </p>
    </div>
  )
}
