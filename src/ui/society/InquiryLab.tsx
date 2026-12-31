import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BadgeCheck,
  ChartColumn,
  CircleHelp,
  FileSearch,
  History,
  LockKeyhole,
  MessagesSquare,
  MessageSquareOff,
  ScanSearch,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import {
  arms,
  canAsk,
  compareAt,
  conditions,
  inquiryWorld,
  receiptAt,
  runInquiry,
  stateOf,
  type Arm,
  type Inquiry,
} from '../../society/inquiry.ts'
import {
  branchAt,
  defaultInquiry,
  historyTable,
  inquiryReport,
  peopleTable,
  saveInquiry,
  type InquiryView,
} from '../../society/inquiry-record.ts'
import { current } from '../../society/metrics.ts'
import type { Society } from '../../society/types.ts'
import { saveFile } from '../common.tsx'
import { Avatar } from '../Avatar.tsx'
import { Action, Exports, Message, Timebar, colorStyle, pc, stamp } from './controls.tsx'
import { armColors, InquiryFlow, type ChangeView } from './InquiryFlow.tsx'
import { InquirySweep } from './InquirySweep.tsx'
import { InquiryCatalog } from './InquiryCatalog.tsx'
import { InquiryProbe } from './InquiryProbe.tsx'
import './inquiry.css'

type Props = {
  original: Society
  view: InquiryView
  setView: (v: InquiryView) => void
  paused: boolean
  open: (start: Society, view: InquiryView) => void
  visit: (w: Society, id: Arm, person: number, message?: number) => void
}
const icons: Record<Arm, LucideIcon> = {
  A: MessageSquareOff,
  B: LockKeyhole,
  C: MessagesSquare,
  D: BadgeCheck,
}
function laneAt(run: Inquiry, id: Arm, tick: number) {
  const world = inquiryWorld(run, id, tick)
  const frame = current(world, run.topic)
  return { id, world, frame, proof: receiptAt(run, id, tick) }
}
type Lane = ReturnType<typeof laneAt>
function ArmCard({ lane, view, set }: { lane: Lane; view: InquiryView; set: ChangeView }) {
  const { id, world, frame, proof } = lane
  const Icon = icons[id]
  const side = id === view.left ? '左侧' : id === view.right ? '右侧' : ''
  return (
    <button
      type="button"
      title={side === '左侧' ? '换到右侧' : side ? '已在右侧' : '设为右侧'}
      aria-pressed={!!side}
      style={colorStyle(armColors[id])}
      className="sx-card iq-arm"
      onClick={() => {
        if (id === view.left) set({ right: view.left, left: view.right })
        else set({ right: id })
      }}
    >
      <span className="iq-tag">
        <i>{id}</i>
        {conditions[id].name}
        {side ? <span className="iq-side">{side}</span> : <Icon size={18} />}
      </span>
      <span className="iq-number">
        <strong>{frame.acting}</strong>
        <small> 人{world.issues[view.topic].yes}</small>
      </span>
      <span className="iq-mini-bar">
        <i style={{ width: pc(frame.acting / world.people.length, 2) }} />
      </span>
      <small>
        {id === 'A' ? (
          '暂停一次自主交流'
        ) : proof.status === 'pending' ? (
          '等待查档'
        ) : proof.status === 'missing' ? (
          '查无原始档案'
        ) : proof.status === 'erased' ? (
          '原件已删除'
        ) : (
          <>
            <span>同源到达 {proof.reached.length} 人</span>
            {' · '}
            <span>持签 {proof.held.length} 人</span>
          </>
        )}
      </small>
    </button>
  )
}

function receiptLabel(lane: Lane, id: number) {
  const { proof, world } = lane
  if (proof.status === 'silent') return '本次未查档'
  if (proof.status === 'missing') return '查无原始档案'
  if (proof.status === 'pending') return '等待投递'
  const hit = proof.first[id]
  if (!hit) return '未收到本次回执或同源说法'
  if (proof.status === 'erased') return '原始档案已删除'
  return (
    stamp(hit.tick) +
    ' ' +
    (hit.tick === world.tick
      ? '到达，尚未处理'
      : proof.held.includes(id)
        ? '到达，仍持签'
        : hit.signed
          ? '到达，签名已不在记忆中'
          : '收到同源说法')
  )
}

function Personal({
  left,
  right,
  view,
  probe,
  set,
  visit,
  first,
}: {
  left: Lane
  right: Lane
  probe: () => void
  view: InquiryView
  set: ChangeView
  visit: Props['visit']
  first: ReturnType<typeof compareAt>['first']
}) {
  const { focus, topic, actor } = view
  const { people, issues } = left.world
  const issue = issues[topic]
  const person = people[focus]
  const gap = first.find((item) => item.id === focus)
  const p = left.frame.people[focus],
    q = right.frame.people[focus]
  const label =
    stateOf(p) === stateOf(q)
      ? p.known
        ? '当前选择相同'
        : '两边都未读'
      : p.known && q.known
        ? '行动不同'
        : '仅一边已读'
  const receipt = right.proof.first[focus]
  return (
    <section className="sx-card iq-panel iq-person" aria-label="个人对照">
      <div className="sx-line sx-wrap-row">
        <h2>
          <ScanSearch size={18} />
          个人对照
        </h2>
        <div className="sx-inline sx-wrap-row">
          <span className="iq-status">{label}</span>
          <Action compact disabled={view.tick === view.fork || (!p.known && !q.known)} onClick={probe}>
            拆解这一步
          </Action>
        </div>
      </div>
      <div className="sx-line iq-name sx-wrap-row">
        <div className="sx-by">
          <Avatar size={38} id={focus} />
          <select aria-label="核对居民" value={focus} onChange={(e) => set({ focus: +e.target.value })}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {actor === p.id ? '（查证人）' : ''}
              </option>
            ))}
          </select>
        </div>
        {gap && (
          <button className="sx-link" type="button" onClick={() => set({ tick: gap.tick })}>
            首次不同 {stamp(gap.tick)}
          </button>
        )}
      </div>
      <div className="iq-profiles">
        {[left, right].map((lane) => {
          const { world, id, proof } = lane
          const mind = world.people[focus].minds[topic]
          const known = lane.frame.people[focus].known
          const hit = proof.first[focus]
          return (
            <div key={id} className="iq-profile" style={colorStyle(armColors[id])}>
              <div className="iq-tag">
                <i>{id}</i>
                {conditions[id].name}
              </div>
              <strong>{!known ? '未读' : mind.act ? issue.yes : issue.no}</strong>
              {(
                [
                  ['个人相信', mind.belief],
                  ['群体预期', mind.expectation],
                ] as const
              ).map(([name, value]) => (
                <div key={name}>
                  <div className="sx-line">
                    <small>{name}</small>
                    <b>{known ? pc(value, 1) : '—'}</b>
                  </div>
                  <div className="iq-mini-bar">
                    <i style={{ width: known ? pc(value, 1) : 0 }} />
                  </div>
                </div>
              ))}
              <p>{known ? mind.reason : '尚未处理这个议题的消息。'}</p>
              <small>{receiptLabel(lane, focus)}</small>
              {hit && proof.status !== 'erased' && (
                <button
                  type="button"
                  className="sx-link"
                  aria-label={'查看 ' + id + ' 的回执路径'}
                  onClick={() => visit(world, id, focus, hit.message)}
                >
                  <Waypoints size={14} />
                  回执路径
                </button>
              )}
              <Action compact onClick={() => visit(world, id, focus)}>
                进入 {id} 世界 <ArrowUpRight size={14} />
              </Action>
            </div>
          )
        })}
      </div>
      {gap && (!receipt || gap.tick <= receipt.tick) && right.id !== 'A' && (
        <small className="iq-hint">
          {person.name}在首次行动分歧前，尚未处理 {right.id}{' '}
          的这条回执或同源说法。也可查看其邻居行动和其他消息。
        </small>
      )}
    </section>
  )
}

function Details({
  run,
  view,
  set,
  visit,
  paused,
}: {
  run: Inquiry
  view: InquiryView
  set: ChangeView
  visit: Props['visit']
  paused: boolean
}) {
  const [playing, play] = useState(false)
  const [probe, show] = useState(false)
  useEffect(() => {
    if (paused) play(false)
  }, [paused])
  const { left, right, tick, topic } = view
  const lanes = useMemo(() => arms.map((id) => laneAt(run, id, tick)), [run, tick])
  const pair = useMemo(() => compareAt(run, left, right, tick), [run, left, right, tick])
  const name = 'inquiry-' + run.start.config.seed + '-t' + view.fork + '-' + view.actor
  function edit(patch: Partial<InquiryView>) {
    play(false)
    set(patch)
  }
  const noTime = view.fork + 2 > run.start.config.duration
  const leftLane = lanes.find((l) => l.id === left)!,
    rightLane = lanes.find((l) => l.id === right)!
  return (
    <>
      <div className="iq-arms">
        {lanes.map((lane) => (
          <ArmCard key={lane.id} lane={lane} view={view} set={edit} />
        ))}
      </div>
      {(noTime || lanes[1].proof.status === 'missing' || !run.start.issues[topic].onFile) && (
        <Message>
          {noTime
            ? '回执在终局决策后才送达，来不及影响本轮行动。'
            : '查档时原始记录已删除。B、C、D 都无法取得可核验回执。'}
        </Message>
      )}
      <Timebar
        parallel
        tick={tick}
        min={view.fork}
        duration={run.start.config.duration}
        to={(tick) => set({ tick })}
        playing={playing && !paused}
        play={play}
        side={
          <Action
            icon={History}
            compact
            onClick={() => edit({ tick: Math.min(view.fork + 2, run.start.config.duration) })}
          >
            {noTime ? '查档结果' : '首次可读'}
          </Action>
        }
      />
      <div className="iq-work">
        <InquiryFlow run={run} view={view} set={edit} comparison={pair} />
        <Personal
          view={view}
          left={leftLane}
          right={rightLane}
          set={edit}
          visit={visit}
          first={pair.first}
          probe={() => {
            play(false)
            show(true)
          }}
        />
      </div>
      {probe && (
        <InquiryProbe
          run={run}
          view={view}
          close={() => show(false)}
          inspect={(id, letter) => visit(inquiryWorld(run, id, view.tick), id, view.focus, letter)}
        />
      )}
      <div className="sx-line sx-wrap-row iq-foot">
        <small>只统计本次查档产生的消息链。回执到达不等于它导致了行动变化。</small>
        <Exports
          items={[
            { label: '导出查证回放', onClick: () => saveFile(saveInquiry(run.start, view), name + '.json') },
            {
              label: '查证报告',
              onClick: () => saveFile(inquiryReport(run, view), name + '.md', 'text/markdown'),
            },
            { label: '逐人 CSV', onClick: () => saveFile(peopleTable(run, view), name + '.csv', 'text/csv') },
            {
              label: '逐步 CSV',
              onClick: () => saveFile(historyTable(run, view), name + '-steps.csv', 'text/csv'),
            },
          ]}
        />
      </div>
    </>
  )
}

export function InquiryLab({ original, view, setView, paused, visit, open }: Props) {
  const [batch, show] = useState(false)
  const [catalog, showCatalog] = useState(false)
  const { actor, topic, fork } = view
  const issue = original.issues[topic]
  const start = useMemo(() => branchAt(original, fork), [original, fork])
  const [run, error] = useMemo(() => {
    try {
      return [runInquiry(start, actor, topic), ''] as const
    } catch (e) {
      return [null, (e as Error).message] as const
    }
  }, [start, actor, topic])
  const options = start.people.filter((p) => canAsk(start, p.id, topic))
  const lower = Math.min(issue.opened + 1, original.config.duration - 1)
  function update(patch: Partial<InquiryView>) {
    setView({ ...view, ...patch })
  }
  const many = original.issues.length > 1
  return (
    <div className="iq-lab sx-stack">
      <section className="sx-card iq-setup">
        <div className="iq-lead">
          <span className="iq-emblem">
            <FileSearch size={23} />
          </span>
          <div>
            <h2>一人查证，谁会改变行动？</h2>
            {many ? (
              <select
                aria-label="查证议题"
                value={topic}
                onChange={(e) => setView(defaultInquiry(original, actor, +e.target.value, fork))}
              >
                {original.issues.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.claim}
                  </option>
                ))}
              </select>
            ) : (
              <p title={issue.claim}>{issue.claim}</p>
            )}
          </div>
        </div>
        <div className="iq-options">
          <label>
            查证人
            <select
              aria-label="查证人"
              value={actor}
              onChange={(e) =>
                update({ actor: +e.target.value, focus: +e.target.value, tick: start.config.duration })
              }
            >
              {start.people.map((p) => (
                <option key={p.id} value={p.id} disabled={!canAsk(start, p.id, topic)}>
                  {p.name}
                  {start.pending[p.id] ? ' · 已安排' : !p.minds[topic].heard ? ' · 未读' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            查证时点
            <select
              aria-label="查证时点"
              value={fork}
              onChange={(e) => update({ fork: +e.target.value, tick: start.config.duration })}
            >
              {Array.from({ length: start.config.duration - lower }, (_, i) => (
                <option key={i} value={lower + i}>
                  {stamp(lower + i)}
                </option>
              ))}
            </select>
          </label>
          <div className="sx-inline iq-tools">
            <Action compact onClick={() => showCatalog(true)}>
              已完成实验
            </Action>
            <Action compact icon={ChartColumn} disabled={!run} onClick={() => show(true)}>
              换种子复核
            </Action>
          </div>
        </div>
      </section>
      {run ? (
        <Details
          key={[actor, topic, fork, start.config.seed].join('-')}
          run={run}
          view={view}
          set={update}
          visit={visit}
          paused={paused || batch || catalog}
        />
      ) : (
        <section className="sx-card sx-pad sx-stack">
          <h2>
            <FileSearch size={19} />
            {start.people[actor].name}暂时不能参加这组对照
          </h2>
          <p>
            {error}。本步有 {options.length} 位已读且尚未安排操作的居民。可以更换查证时点或查证人。
          </p>
          {!!options.length && (
            <Action onClick={() => update({ actor: options[0].id, focus: options[0].id })}>
              改由{options[0].name}查证
            </Action>
          )}
        </section>
      )}
      <details className="sx-card iq-notes">
        <summary>
          <CircleHelp size={16} />
          四个分支如何比较
        </summary>
        <p>
          四组从 {stamp(fork)} 的同一时刻出发，只替换{start.people[actor].name}
          下一步的自主发言和查档，不指定行动。其他人的已安排选择照常执行。起点之后不重放额外干预，原世界保持不变。
        </p>
        {arms.map((id) => (
          <p key={id}>
            <b>
              {id} · {conditions[id].name}
            </b>
            　{conditions[id].detail}。
            {id === 'B'
              ? '其他人仍可看到查证人的行动。'
              : id === 'C'
                ? '口述仍注明出处，按照普通证词处理。'
                : id === 'D'
                  ? '可核验记录会提高证据权重并降低从众压力。'
                  : ''}
          </p>
        ))}
        <p>
          新消息在本步末尾送达，下一步才会参与判断。同源到达按回执及其后代消息去重，包括本人，不包含独立查档和单纯质疑。持签只计步末记忆里仍有本次签名的人。
        </p>
        <p>
          流带连接同一居民在两边的行动。未读单独计数。人数净差为右侧减左侧，既包含两边都已读但行动不同的人，也包含只在一边已读的人。
        </p>
        <p>内置个案为事后挑选，只用于复盘。批量比较时不根据运行结果挑选种子。</p>
      </details>
      {catalog && (
        <InquiryCatalog
          close={() => showCatalog(false)}
          open={(w, v) => {
            showCatalog(false)
            open(w, v)
          }}
        />
      )}
      {batch && (
        <InquirySweep
          start={start}
          view={view}
          close={() => show(false)}
          open={(base, v) => {
            show(false)
            open(base, v)
          }}
        />
      )}
    </div>
  )
}
