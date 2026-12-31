import { useEffect, useRef, useState } from 'react'
import { ChartColumn, Download, Play, ScanSearch } from 'lucide-react'
import { arms, conditions, compareAt, runInquiry, type Arm } from '../../society/inquiry.ts'
import { inspectSample } from '../../society/inquiry-catalog.ts'
import type { InquiryView } from '../../society/inquiry-record.ts'
import {
  difference,
  filters,
  followups,
  inquiryTable,
  reviewRows,
  summarizeInquiry,
  type BatchPlan,
  type Filter,
  type Measurement,
} from '../../society/inquiry-study.ts'
import { book } from '../../society/snapshot.ts'
import type { Society } from '../../society/types.ts'
import { Modal, saveFile } from '../common.tsx'
import { Action, Message, stamp } from './controls.tsx'
import { delta } from './InquiryFlow.tsx'
import { beginBatch } from './inquiry-batch.ts'

type Props = {
  start: Society
  view: InquiryView
  open: (base: Society, view: InquiryView) => void
}
const fmt = (v: number | null) => (v === null ? '—' : v.toFixed(2).replace('-', '−'))

export function Results({ start, view, rows, open, plan }: Props & { rows: Measurement[]; plan: BatchPlan }) {
  const [error, warn] = useState('')
  const [left, toLeft] = useState(view.left)
  const [right, toRight] = useState(view.right)
  const [selected, select] = useState(rows.find((r) => r.eligible)?.seed)
  const [filter, subset] = useState<Filter>('eligible')
  const stats = summarizeInquiry(rows, left, right)
  const { count, total, lower, same, higher, mean, allMean, interval } = stats
  const issue = start.issues[view.topic]
  const choices = reviewRows(rows, left, right, filter)
  const pick = choices.find((r) => r.seed === selected) ?? choices[0]
  const armSelect = (side: '左' | '右') => (
    <select
      aria-label={'批量对照' + side + '侧'}
      value={side === '左' ? left : right}
      onChange={(e) => {
        const a = e.target.value as Arm
        if (side === '左') {
          if (a === right) toRight(left)
          toLeft(a)
        } else {
          if (a === left) toLeft(right)
          toRight(a)
        }
      }}
    >
      {arms.map((a) => (
        <option key={a} value={a}>
          {a} · {conditions[a].name}
        </option>
      ))}
    </select>
  )
  function inspect(row: Measurement) {
    try {
      const w = inspectSample(plan, row)
      const tick = w.config.duration
      let focus = view.actor
      if (filter !== 'eligible') {
        const { flow, first } = compareAt(runInquiry(w, view.actor, view.topic), left, right, tick)
        const target =
          filter === 'offset'
            ? flow.links.find((l) => l.from === 'no' && l.to === 'yes')?.ids[0]
            : filter === 'exposure'
              ? flow.exposure[0]
              : undefined
        focus = target ?? flow.switched[0] ?? first[0]?.id ?? flow.exposure[0] ?? view.actor
      }
      open(w, { ...view, left, right, tick, focus })
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <>
      <div className="sx-line sx-wrap-row">
        <h3 role="status">
          {count} 组已读 · {total - count} 组未读
        </h3>
        <Action
          compact
          icon={Download}
          onClick={() =>
            saveFile(
              inquiryTable(rows),
              'inquiry-pairs-' +
                view.actor +
                '-t' +
                view.fork +
                '-' +
                plan.setting +
                '-' +
                plan.first +
                '-' +
                plan.total +
                '.csv',
              'text/csv',
            )
          }
        >
          查证配对 CSV
        </Action>
      </div>
      {error && <Message error>{error}</Message>}
      {!count ? (
        <Message>这一批种子里没有人选满足已读条件，无法估计已读者的配对差异。可改用更晚的查证时点。</Message>
      ) : (
        <>
          <div className="sx-line sx-wrap-row">
            <b>
              末步「{issue.yes}」人数 · {right} − {left}
            </b>
            <div className="iq-pair">
              {armSelect('左')}
              <span>与</span>
              {armSelect('右')}
            </div>
          </div>
          <div className="iq-stats">
            <div>
              <small>已读组平均差</small>
              <b>{fmt(mean)} 人</b>
            </div>
            <div>
              <small>约 95% 区间</small>
              <b>{interval ? interval.map(fmt).join(' ～ ') : '样本不足'}</b>
            </div>
            <div>
              <small>全部种子平均差</small>
              <b>{fmt(allMean)} 人</b>
            </div>
          </div>
          <div className="iq-strip" aria-hidden="true">
            {[lower, same, higher, total - count].map((n, i) => (
              <i hidden={!n} style={{ flex: n }} key={i} />
            ))}
          </div>
          <div className="iq-legend">
            {['减少', '相同', '增加', '未读'].map((name, i) => (
              <span key={i}>
                <i />
                {name} {[lower, same, higher, total - count][i]} 组
              </span>
            ))}
          </div>
          <p className="sx-prose">
            每个种子只换一次人际网络和居民属性，同组四个分支共用起点。未读组不更换查证人，按未干预运行，差值为
            0。区间用已读组的配对差标准误估计，仅表示模型内种子间的波动。
          </p>
          <div className="sx-line sx-wrap-row iq-review">
            <label>
              复盘范围
              <select aria-label="复盘范围" value={filter} onChange={(e) => subset(e.target.value as Filter)}>
                {Object.entries(filters).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className="sx-inline">
              <label htmlFor="iq-seed">复盘种子</label>
              <select
                id="iq-seed"
                disabled={!pick}
                value={pick?.seed ?? ''}
                onChange={(e) => select(+e.target.value)}
              >
                {!pick && <option value="">没有符合的种子</option>}
                {choices.map((r) => (
                  <option key={r.seed} value={r.seed}>
                    {r.seed} · 净差 {delta(difference(r, left, right).delta)} 人
                  </option>
                ))}
              </select>
            </div>
            {pick && (
              <Action solid compact icon={ScanSearch} onClick={() => inspect(pick)}>
                复盘这组
              </Action>
            )}
          </div>
          {pick && (
            <small>
              符合条件 {choices.length} 组 · 种子 {pick.seed} · 两边都读过的人中，
              {difference(pick, left, right).more} 人改为「{issue.yes}
              」，{difference(pick, left, right).fewer} 人改为「{issue.no}」。另有{' '}
              {difference(pick, left, right).exposure} 人只在一边已读。
            </small>
          )}
        </>
      )}
    </>
  )
}

export function InquirySweep({ start, view, open, close }: Props & { close: () => void }) {
  const [completed, set] = useState(0)
  const [running, active] = useState(false)
  const [error, warn] = useState('')
  const [rows, setRows] = useState<Measurement[]>([])
  const cancel = useRef<() => void>(() => {})
  const [initial, from] = useState('0')
  const [total, size] = useState(100)
  const [setting, adjust] = useState<BatchPlan['setting']>('keep')
  const [local, inPage] = useState(false)
  const first = Number(initial)
  const { actor, topic } = view
  const plan = { base: book(start), actor, topic, first, total, setting }
  const valid = /^\d+$/.test(initial) && Number.isSafeInteger(first) && first + total <= 4294967296
  const moved = start.commands.some((c) => c.op.type === 'move')
  const full = setting !== 'keep' && start.commands.length >= 255
  const review = !!rows.length
  function stop() {
    cancel.current()
    active(false)
  }
  useEffect(() => () => cancel.current(), [])
  function run() {
    set(0)
    inPage(false)
    warn('')
    active(true)
    cancel.current = beginBatch(plan, (data) => {
      if ('completed' in data) set(data.completed)
      else if ('local' in data) inPage(true)
      else {
        stop()
        if ('error' in data) warn(data.error)
        else setRows(data.rows)
      }
    })
  }
  return (
    <Modal wide title="换种子复核" close={close}>
      <div className="sx-stack sx-pad">
        <h3>
          <ChartColumn size={18} />
          {start.people[actor].name} · {stamp(start.tick)} 查证 · {start.issues[topic].claim}
        </h3>
        {moved ? (
          <Message>
            此前有居民操作。换种子后，可见的消息和联系人可能不同，无法安全重演。请把查证时点调回第一次居民操作之前。
          </Message>
        ) : (
          <>
            {review || running ? (
              <div className="sx-line sx-wrap-row">
                <span className="sx-prose">
                  种子 {first}–{first + total - 1} · {followups[setting].name} · 运行到{' '}
                  {stamp(start.config.duration)}
                </span>
                {review && (
                  <Action compact onClick={() => setRows([])}>
                    调整复核条件
                  </Action>
                )}
              </div>
            ) : (
              <>
                <p className="sx-prose">
                  重新生成 {start.people.length} 人的世界，重放截至 {stamp(start.tick)}{' '}
                  的剧本、事件和规则调整。固定同一位居民与同一议题，每组运行至 {stamp(start.config.duration)}
                  。在本机计算，无需联网。
                </p>
                <div className="iq-plan">
                  <label>
                    起始种子
                    <input
                      type="number"
                      min={0}
                      max={4294967296 - total}
                      step={1}
                      value={initial}
                      onChange={(e) => from(e.target.value)}
                    />
                  </label>
                  <label>
                    复核组数
                    <select value={total} onChange={(e) => size(+e.target.value)}>
                      {[10, 100, 1000].map((n) => (
                        <option key={n} value={n}>
                          {n} 组
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    查证后规则
                    <select value={setting} onChange={(e) => adjust(e.target.value as BatchPlan['setting'])}>
                      {Object.entries(followups).map(([id, item]) => (
                        <option value={id} key={id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {valid ? (
                  <small>
                    种子 {first}–{first + total - 1}，每组 4
                    条路径。额外规则只作用于查证时点之后的决策，同组四条路径一起调整。当前世界保持不变。
                  </small>
                ) : (
                  <Message error>起始种子须为非负整数，最后一组不能超过 4294967295。</Message>
                )}
                {full && <Message error>操作记录剩余的容量只够安排一次查证，请沿用原有规则。</Message>}
                <Action solid disabled={!valid || full} icon={Play} onClick={run}>
                  运行 {total} 组
                </Action>
              </>
            )}
            {running && (
              <>
                <div className="sx-line">
                  <b>
                    已完成 {completed} / {total} 组
                  </b>
                  <Action compact onClick={stop}>
                    停止计算
                  </Action>
                </div>
                <progress aria-label="查证复核进度" value={completed} max={total} />
                {local && <small>此浏览器未启用后台线程，正在逐组计算。仍可停止或关闭。</small>}
              </>
            )}
            {review && <Results start={start} view={view} open={open} rows={rows} plan={plan} />}
            {error && <Message error>{error}</Message>}
          </>
        )}
      </div>
    </Modal>
  )
}
