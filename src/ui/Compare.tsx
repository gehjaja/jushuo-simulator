import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  ChevronRight,
  Download,
  GitCompareArrows,
  GitFork,
  ArrowLeftRight,
  ScanSearch,
  Blocks,
} from 'lucide-react'
import type { Metrics } from '../core/metrics.ts'
import { buildComparison } from '../core/report.ts'
import type { Entry, World } from '../core/types.ts'
import { Trends } from './Trends.tsx'
import { audienceLabel } from './Audience.tsx'
import { Batch } from './Batch.tsx'
import type { StudyLink } from '../conditions.ts'
import type { Pair } from '../core/experiment.ts'
import { operatorNames, operators } from '../core/evolution.ts'
import { previewEnd, type Lab } from '../lab.ts'
import { Avatar } from './Avatar.tsx'
import { pct, ruleLabel, ruleNames, saveFile, Select, tickText } from './common.tsx'

type Props = {
  lab: Lab
  study?: StudyLink
  savePair: (pair: Pair, topic: number, impactTarget?: string) => void
  open: (index: number, topic: number) => void
  trace: (world: World, id: number, entry?: Entry) => void
  fork: () => void
}

function rows(m: Metrics, w: World) {
  return [
    ['到达率', pct(m.reach, 2) + '  ·  ' + m.reached + '/' + w.config.population],
    ['平均失真率', pct(m.distortion, 2)],
    ['槽位偏离度', pct(m.slotDeviation, 2)],
    ['版本树变异占比', pct(m.changedShare, 2)],
    ['消息版本', String(m.variants.length)],
    ['平均信任变化', (m.trustChange > 0 ? '+' : '') + m.trustChange.toFixed(5)],
  ]
}

export function Compare({ lab, open, trace, fork, study, savePair }: Props) {
  const { runs, active } = lab
  const group = runs[active].group
  const peers = runs.map((_, i) => i).filter((i) => i !== active)
  const parent = runs[active].world.branch.parent
  const alt =
    peers.find((i) => runs[i].group === group && runs[i].world.branch.name === parent) ??
    peers.find((i) => runs[i].group === group) ??
    peers[0] ??
    active
  const [indices, setIndices] = useState([active, alt])
  const [topics, setTopics] = useState([runs[active].topic, runs[alt].topic])
  const [query, setPhrase] = useState<string | null>(null)
  const savedTarget = runs[indices[0]].impactTarget
  const defaultImpact =
    savedTarget && indices.every((i, j) => runs[i].impactTarget === savedTarget && topics[j] === 0)
      ? savedTarget
      : ''
  const exactImpact = query === null && !!defaultImpact
  const phrase = query ?? defaultImpact
  const [draft, setDraft] = useState('')
  const [tracking, setTracking] = useState(false)
  const [batch, setBatch] = useState(!!study)
  const ends = useMemo(() => indices.map((i) => previewEnd(runs[i])), [indices, runs])
  const report = useMemo(
    () =>
      buildComparison(ends[0], ends[1], {
        leftTopic: topics[0],
        rightTopic: topics[1],
        phrase,
        exactImpact,
      }),
    [ends, topics, phrase, exactImpact],
  )
  const { sameOrigin: same, rulesChanged, earlierRules } = report
  function change(side: number, index: number) {
    if (index === indices[1 - side]) {
      swap()
      return
    }
    setIndices(indices.map((old, i) => (i === side ? index : old)))
    setTopics(topics.map((old, i) => (i === side ? runs[index].topic : old)))
  }
  function swap() {
    setIndices([...indices].reverse())
    setTopics([...topics].reverse())
  }
  const exportReport = () => saveFile(JSON.stringify(report, null, 2), 'comparison.json')
  return (
    <section className="subpage compare">
      <div className="page-heading">
        <h1>分支对照</h1>
        <div className="button-group">
          <button
            className={'btn batch-btn' + (batch ? ' chosen' : '')}
            aria-expanded={batch}
            onClick={() => setBatch(!batch)}
          >
            <Blocks size={16} />
            100 组实验
          </button>
          <button className="btn" onClick={fork}>
            <GitFork size={16} />
            创建分支
          </button>
          <button className="btn primary" onClick={exportReport}>
            <Download size={16} />
            导出对照
          </button>
        </div>
      </div>
      {batch && (
        <Batch
          ends={ends}
          topics={topics}
          phrase={phrase}
          exactImpact={exactImpact}
          close={() => setBatch(false)}
          trace={trace}
          study={study}
          savePair={(pair, topic, query, exact) => {
            savePair(pair, topic, exact ? query : undefined)
            setIndices([runs.length, runs.length + 1])
            setTopics([topic, topic])
            setPhrase(exact ? null : query)
            setTracking(false)
            setBatch(false)
            window.scrollTo(0, 0)
          }}
        />
      )}
      <div className={'comparison-info ' + (same ? 'matched' : 'mismatch')}>
        {same ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
        <span>
          {same
            ? '相同初始条件和投放记录 · Seed ' + ends[0].config.seed
            : report.knowledgeChanges
              ? report.knowledgeChanges.length === 1
                ? '仅事前知情不同 · ' +
                  report.knowledgeChanges[0].name +
                  '仅在 ' +
                  (report.knowledgeChanges[0].left ? 'A' : 'B') +
                  ' 知道「' +
                  report.knowledgeChanges[0].activity +
                  '」'
                : '日程分配方式不同 · ' + report.knowledgeChanges.length + ' 处知情差异'
              : '初始条件、事件或投放记录不同，结果仅供观察'}
          {exactImpact && ' · 影响完整匹配'}
          {rulesChanged.length > 0 && ' · 规则差异为' + rulesChanged.map((k) => ruleNames[k]).join('、')}
          {earlierRules.length > 0 && ' · 运行中还调整过' + earlierRules.map((k) => ruleNames[k]).join('、')}
          {report.modelHistoryDiffers && ' · 模型调用记录不同'}
        </span>
        <small>按各分支记录及现行规则推演至终点，保留当前进度</small>
        <button
          className="text-btn"
          aria-expanded={tracking}
          onClick={() => {
            setDraft(query ?? '')
            setTracking(!tracking)
          }}
        >
          <ScanSearch />
          追踪说法
        </button>
      </div>
      {tracking && (
        <form
          className="claim-form card form-body"
          onSubmit={(e) => {
            e.preventDefault()
            setPhrase(draft.trim())
          }}
        >
          <input
            aria-label="追踪词句"
            maxLength={160}
            value={draft}
            placeholder="输入想追踪的词句，例如“全面停用”"
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="btn primary" disabled={!draft.trim()}>
            应用追踪
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPhrase(null)
              setDraft('')
              setTracking(false)
            }}
          >
            恢复默认追踪
          </button>
          <p className="note">
            {defaultImpact
              ? '默认追踪影响槽位与“' + defaultImpact + '”完全相同的说法。'
              : '天文社示例默认识别取消夜跑的肯定说法。其他事件默认追踪新出现的事件或影响，忽略单纯省略。'}
            自定义词句在事件或影响中逐字匹配，含否定和疑问句。保留人数可能包括质疑者。
          </p>
        </form>
      )}
      <div className="comparison-columns">
        {ends.map((w, side) => {
          const { metrics: m, match: conclusion, modelInteractions, archivedEdits } = report.branches[side]
          const topic = topics[side]
          const watched = w.topics[topic]
          const novel = report.observation.mode === 'novel'
          const label = '“' + report.observation.phrase + '”'
          const policy = w.rules.evolution,
            other = ends[1 - side].rules.evolution
          return (
            <div className={'compare-column side-' + side} key={side}>
              <section className="card comparison-main">
                <div className="branch-select">
                  <b>{side === 0 ? 'A' : 'B'}</b>
                  <Select
                    label={side === 0 ? '分支 A' : '分支 B'}
                    value={indices[side]}
                    onChange={(i) => change(side, +i)}
                  >
                    {runs.map((r, i) => (
                      <option key={i} value={i}>
                        {r.world.branch.name} · {r.world.config.name} #{i + 1}
                      </option>
                    ))}
                  </Select>
                  <button className="text-btn" onClick={() => open(indices[side], topic)}>
                    查看终局 <ChevronRight />
                  </button>
                </div>
                {w.topics.length > 1 ? (
                  <Select
                    label={'观察事件 ' + (side + 1)}
                    value={topic}
                    onChange={(v) => setTopics(topics.map((t, i) => (i === side ? +v : t)))}
                  >
                    {w.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.text}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <p className="note">{watched?.text || '尚未投放事件'}</p>
                )}
                <div className="tags">
                  <span>{tickText(w.tick)}</span>
                  {rulesChanged.map((k) => (
                    <span key={k}>
                      {ruleNames[k]} {ruleLabel(k, w.rules)}
                    </span>
                  ))}
                  {!rulesChanged.length && <span>终局规则相同</span>}
                  {modelInteractions > 0 && <span>模型调用 {modelInteractions} 次</span>}
                  {archivedEdits > 0 && <span>旧版历史改写 {archivedEdits} 次</span>}
                  {w.config.agenda?.length && (
                    <span>
                      日程 {w.config.agenda.length} 项 · {audienceLabel(w.config)}
                    </span>
                  )}
                  {rulesChanged.includes('evolution') &&
                    operators
                      .filter((k) => policy.weights[k] !== other.weights[k])
                      .map((k) => (
                        <span key={k}>
                          {operatorNames[k]}权重 {policy.weights[k]}
                        </span>
                      ))}
                  {rulesChanged.includes('evolution') &&
                    (['qualifiers', 'responses', 'substitutions'] as const).map(
                      (k) =>
                        JSON.stringify(policy[k]) !== JSON.stringify(other[k]) && (
                          <span key={k}>
                            {k === 'qualifiers' ? '修饰词库' : k === 'responses' ? '处置词' : '自定义替换'}
                            有差异
                          </span>
                        ),
                    )}
                </div>
                <div className={'result ' + (conclusion ? 'positive' : '')}>
                  <h3>
                    {!watched
                      ? '暂无结论'
                      : conclusion?.origin === 'input'
                        ? '原文已有' + label
                        : phrase
                          ? (conclusion ? '匹配' : '未匹配') + label
                          : novel
                            ? conclusion
                              ? '出现新增说法'
                              : '没有新增说法'
                            : (conclusion ? '出现' : '未出现') + label}
                  </h3>
                  {conclusion ? (
                    <>
                      <p>
                        {tickText(conclusion.tick)} · {w.residents[conclusion.actor].name}
                        {w.messages[conclusion.message].hop ? '首次传出' : '投放原文'} · {conclusion.audience}{' '}
                        人收到 · {conclusion.retained} 人保留
                        {conclusion.origin === 'custom'
                          ? ' · 自定义替换'
                          : conclusion.origin === 'model'
                            ? ' · 模型改写'
                            : conclusion.origin === 'archive'
                              ? ' · 旧版记录'
                              : ''}
                      </p>
                      {novel && <p>人数覆盖全部新增事件或影响。以下为第一条。</p>}
                      {novel && <p className="sample-quote">{w.messages[conclusion.message].text}</p>}
                      <button
                        onClick={() =>
                          trace(
                            w,
                            conclusion.message,
                            w.log.find((e) => e.outputs.includes(conclusion.message)),
                          )
                        }
                      >
                        追溯结论 <ChevronRight size={15} />
                      </button>
                    </>
                  ) : (
                    <p>
                      {!watched
                        ? '请先投放事件'
                        : exactImpact
                          ? '没有影响槽位完整匹配该说法。'
                          : phrase
                            ? '事件和影响槽位中均未找到该词句。'
                            : novel
                              ? '事件与影响槽位均未产生新的非空内容。'
                              : '截至终点，各次投递均未出现该结论。'}
                    </p>
                  )}
                </div>
                <dl className="comparison-rows">
                  {rows(m, w).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="card turns">
                <h2>
                  <GitCompareArrows size={17} />
                  关键转折点
                </h2>
                {m.milestones
                  .filter((p, i, a) => a.findIndex((o) => o.message === p.message) === i)
                  .map((p) => (
                    <button key={p.message} className="entry-link" onClick={() => trace(w, p.message)}>
                      <Avatar id={p.actor} size={32} />
                      <div>
                        <strong>
                          {tickText(p.tick)} · {w.residents[p.actor].name} · {p.title}
                        </strong>
                        <p>{w.messages[p.message].text}</p>
                      </div>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                {!m.milestones.length && <p className="note">尚无改写或半数到达记录</p>}
              </section>
            </div>
          )
        })}
        <Trends ends={ends} report={report} inspect={(w, e) => trace(w, e.outputs[0] ?? e.selected, e)} />
        <button aria-label="交换左右分支" className="swap icon-btn" onClick={swap}>
          <ArrowLeftRight size={16} />
        </button>
      </div>
    </section>
  )
}
