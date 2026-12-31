import { useEffect, useRef, useState } from 'react'
import { ChartColumn, Download, Play, ScanSearch } from 'lucide-react'
import { arms, conditions, type Arm } from '../../society/inquiry.ts'
import type { InquiryView } from '../../society/inquiry-record.ts'
import {
  difference,
  inquiryTable,
  seedStart,
  summarizeInquiry,
  type Measurement,
} from '../../society/inquiry-study.ts'
import { book } from '../../society/snapshot.ts'
import type { Society } from '../../society/types.ts'
import { Modal, saveFile } from '../common.tsx'
import { Action, Message, stamp } from './controls.tsx'
import { delta } from './InquiryFlow.tsx'
import WorkerFactory from './inquiry-worker.ts?worker&inline'

type Props = {
  start: Society
  view: InquiryView
  open: (base: Society, view: InquiryView) => void
}
const fmt = (v: number | null) => (v === null ? '—' : v.toFixed(2).replace('-', '−'))

function Results({ start, view, rows, open }: Props & { rows: Measurement[] }) {
  const [left, toLeft] = useState(view.left)
  const [right, toRight] = useState(view.right)
  const [selected, select] = useState(rows.find((r) => r.eligible)?.seed)
  const stats = summarizeInquiry(rows, left, right)
  const { count, total, lower, same, higher, mean, allMean, interval } = stats
  const issue = start.issues[view.topic]
  const choices = rows.filter((r) => r.eligible)
  const pick = choices.find((r) => r.seed === selected)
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
    const w = seedStart(book(start), row.seed)
    open(w, { ...view, left, right, tick: start.config.duration, focus: view.actor })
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
              'inquiry-pairs-' + view.actor + '-t' + view.fork + '.csv',
              'text/csv',
            )
          }
        >
          查证配对 CSV
        </Action>
      </div>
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
          <div className="sx-line sx-wrap-row">
            <div className="sx-inline">
              <label htmlFor="iq-seed">复盘种子</label>
              <select id="iq-seed" value={selected} onChange={(e) => select(+e.target.value)}>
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
              种子 {pick.seed} · 两边都读过的人中，{difference(pick, left, right).more} 人改为「{issue.yes}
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
  const worker = useRef<Worker | null>(null)
  const moved = start.commands.some((c) => c.op.type === 'move')
  const { actor, topic } = view
  function stop() {
    worker.current?.terminate()
    worker.current = null
    active(false)
  }
  useEffect(
    () => () => {
      worker.current?.terminate()
      worker.current = null
    },
    [],
  )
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
      active(true)
      agent.onmessage = ({ data }) => {
        if (worker.current !== agent) return
        if (data.error) fail(data.error)
        else if (data.rows) {
          setRows(data.rows)
          stop()
        } else set(data.completed)
      }
      agent.onerror = () => {
        if (worker.current === agent) fail('无法在浏览器后台运行。请允许此页面使用本地 Worker。')
      }
      agent.postMessage({ base: book(start), actor, topic })
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <Modal wide title="换种子复核" close={close}>
      <div className="sx-stack sx-pad">
        <h3>
          <ChartColumn size={18} />
          {start.people[actor].name} · {stamp(start.tick)} 查证 · {start.issues[topic].claim}
        </h3>
        <p className="sx-prose">
          使用种子 0–99 重新生成 {start.people.length}{' '}
          人的世界，重放查证时点前的剧本、事件和规则调整。固定同一位居民与同一议题，每组运行至{' '}
          {stamp(start.config.duration)}。在本机计算，无需联网。
        </p>
        {moved ? (
          <Message>
            此前有居民操作。换种子后，可见的消息和联系人可能不同，无法安全重演。请把查证时点调回第一次居民操作之前。
          </Message>
        ) : running ? (
          <>
            <div className="sx-line">
              <b>已完成 {completed} / 100 组</b>
              <Action compact onClick={stop}>
                停止计算
              </Action>
            </div>
            <progress aria-label="查证复核进度" value={completed} max={100} />
          </>
        ) : rows.length ? (
          <Results start={start} view={view} open={open} rows={rows} />
        ) : (
          <Action solid icon={Play} onClick={run}>
            运行 100 组
          </Action>
        )}
        {error && <Message error>{error}</Message>}
      </div>
    </Modal>
  )
}
