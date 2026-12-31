import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Copy,
  FlaskConical,
  Forward,
  Landmark,
  Mail,
  MapPin,
  Route,
  StepForward,
} from 'lucide-react'
import {
  deliveryPath,
  highlightReceipt,
  impactOf,
  messageImpacts,
  relatedDeliveries,
  type Delivery,
  type Impact,
} from '../../society/influence.ts'
import type { Frame, Society } from '../../society/types.ts'
import { Avatar } from '../Avatar.tsx'
import { Action, pc, deliveryName as name } from './controls.tsx'
import './influence.css'

function Portrait({ id, size = 29 }: { id: number; size?: number }) {
  return id < 0 ? (
    <span className="ri-office" style={{ width: size, height: size }}>
      <Landmark size={size * 0.62} />
    </span>
  ) : (
    <Avatar id={id} size={size} />
  )
}

function headline(w: Society, edge: Delivery) {
  const m = w.messages[edge.message]
  const who = name(w, edge.to)
  const impact = impactOf(w, edge)
  if (impact.status === 'pending') return '第 ' + m.tick + ' 轮送达，' + who + '还没读'
  if (impact.status !== 'tested') return '第 ' + m.tick + ' 轮送达，点开看详情'
  const { after, before, kind, without } = impact
  const action = after.act ? '不去上课' : '照常到课'
  if (kind === 'action' && before?.known && before.act !== after.act) {
    return '第 ' + (m.tick + 1) + ' 轮，这条消息让' + who + '改为' + action
  }
  if (kind === 'belief') {
    return (
      who +
      (after.belief > without.belief ? '更相信停课了' : '更怀疑停课了') +
      (before?.known && before.act === after.act ? '，仍打算' : '，决定') +
      (after.act ? '缺席' : '到课')
    )
  }
  if (kind === 'exposure') return who + '第一次听说，决定' + action
  if (kind === 'action') return '少了这条，' + who + '会改为' + (without.act ? '不去上课' : '照常到课')
  return '少了这条，' + who + '仍会' + action
}

export function TrailButton({ w, edge, open }: { w: Society; edge: Delivery; open: () => void }) {
  const description = useId()
  const summary = useMemo(() => headline(w, edge), [w, edge.message, edge.to])
  const path = deliveryPath(w, edge)
  const ids = [w.messages[path[0].message].from, ...path.map((h) => h.to)]
  const visible = ids.length <= 4 ? ids : [ids[0], null, ...ids.slice(-2)]
  return (
    <div className="ri-strip" role="group" aria-label="座位图上的传播路径">
      <div id={description}>
        <span className="ri-mini">
          {visible.map((id, i) => (
            <span key={i}>
              {i > 0 && <ArrowRight size={15} aria-label="传给" />}
              {id === null ? (
                '…'
              ) : (
                <>
                  <Portrait id={id} size={25} />
                  {name(w, id)}
                </>
              )}
            </span>
          ))}
        </span>
        <small>{summary}</small>
      </div>
      <button aria-describedby={description} aria-haspopup="dialog" onClick={open}>
        谁影响了谁
        <ChevronRight size={15} />
      </button>
    </div>
  )
}

type Decision = Frame['people'][number]
function explain(w: Society, edge: Delivery, impact: Extract<Impact, { status: 'tested' }>) {
  const { kind, otherCarriers, after, without, reason } = impact
  const message = w.messages[edge.message]
  if (kind === 'action') return name(w, edge.to) + reason + '。'
  if (kind === 'exposure') return '这是' + name(w, edge.to) + '第一次听说这件事。'
  if (otherCarriers.length) {
    return (
      name(w, otherCarriers[0], message.topic) +
      (otherCarriers.length > 1 ? '等人' : '') +
      '也转来了同一份原件。'
    )
  }
  if (kind === 'same') return '这条消息没有改变这一轮的相信程度和对同伴的判断。'
  const delta = kind === 'belief' ? after.belief - without.belief : after.expectation - without.expectation
  const points = Math.abs(delta * 100)
  const target = kind === 'belief' ? '对这个说法的相信程度' : '对有多少同伴相信这一说法的估计'
  return (
    '这条消息让' +
    name(w, edge.to) +
    target +
    (delta > 0 ? '提高' : '降低') +
    '了 ' +
    (points < 0.1 ? '不到 0.1' : points.toFixed(1)) +
    ' 个百分点。'
  )
}
function Assessment({
  w,
  edge,
  impact,
  advance,
}: {
  w: Society
  edge: Delivery
  impact: Impact
  advance?: () => void
}) {
  const m = w.messages[edge.message],
    issue = w.issues[m.topic]
  const who = name(w, edge.to)
  const plan = (d: Decision) => (!d.known ? '还没读到' : d.act ? issue.yes : issue.no)
  if (impact.status === 'erased') return <p className="ri-pending">原始记录已删除，无法核对这次影响。</p>
  if (impact.status === 'pending')
    return (
      <div className="ri-pending">
        <div>
          <b>{who}收到了，还没读。</b>
          <p>
            {w.tick < w.config.duration ? '下一轮才会根据消息做决定。' : '实验已结束，没有下一轮的判断。'}
          </p>
        </div>
        {advance && w.tick < w.config.duration && (
          <Action icon={StepForward} solid onClick={advance}>
            前进一轮看反应
          </Action>
        )}
      </div>
    )
  const { before, after } = impact
  const changed = before?.known && after.known && before.act !== after.act
  const columns: [string, Decision | undefined][] = [
    ['读之前', before],
    ['读之后', after],
  ]
  if (impact.status === 'tested') columns.push(['少这条', impact.without])
  return (
    <section className="ri-impact" aria-label={who + '的反应'}>
      <h3>
        <Portrait id={edge.to} size={28} />
        {who}
        {!before?.known ? '第一次做决定' : changed ? '改了主意' : '没有改变选择'}
      </h3>
      <p className="ri-topic">对“{issue.claim}”的相信程度和选择</p>
      <div className="ri-cards">
        {columns.map(([label, d], i) => (
          <div key={label} className={'ri-reading ri-col-' + i}>
            <span>
              {label}
              <small>第 {i === 0 ? m.tick : m.tick + 1} 轮</small>
            </span>
            <strong>{d?.known ? pc(d.belief, 1) : '—'}</strong>
            <b>{d ? plan(d) : '还没读到'}</b>
          </div>
        ))}
      </div>
      {impact.status === 'tested' ? (
        <div className="ri-retry" data-decisive={impact.kind === 'action'}>
          <p>
            <FlaskConical size={16} />
            {impact.kind === 'exposure'
              ? '少了这条，' + who + '还没读过这个议题。'
              : '少了这条，' +
                who +
                (impact.kind === 'action' ? '会选择' : '仍会选择') +
                plan(impact.without) +
                '。'}
          </p>
          <div>{explain(w, edge, impact)}</div>
          <small>只拿掉这条消息，重算{who}这一轮的决定。记住的其他消息和同伴行动保持不变。</small>
        </div>
      ) : (
        <p className="ri-retry">
          {impact.status === 'manual'
            ? '本轮行动由玩家指定，不能归因于消息。'
            : '这条消息超出记忆容量，没有进入本轮判断。'}
        </p>
      )}
    </section>
  )
}

function ifRemoved(impact: Impact) {
  switch (impact.status) {
    case 'tested':
      return impact.kind === 'action' ? '会改选' : impact.kind === 'exposure' ? '还没听说' : '选择不变'
    case 'manual':
      return '玩家指定'
    case 'pending':
      return '还没读'
    case 'erased':
      return '记录已删'
    case 'forgotten':
      return '已遗忘'
  }
}

function groupSummary(w: Society, group: Map<number, Impact>) {
  const tested = [...group].filter(([, x]) => x.status === 'tested')
  if (!tested.length) return ''
  const changes = tested.filter(([, x]) => x.status === 'tested' && x.kind === 'action')
  const exposures = tested.filter(([, x]) => x.status === 'tested' && x.kind === 'exposure')
  if (exposures.length === group.size) return '少了这条，这些人都还没听说这件事'
  const comparable = tested.length - exposures.length
  if (comparable !== group.size) {
    const results = []
    if (comparable) results.push(comparable + ' 名可对照的人里有 ' + changes.length + ' 人会改选')
    if (exposures.length) results.push(exposures.length + ' 人还没听说')
    return '少了这条，' + results.join('，')
  }
  if (!changes.length) return '少了这条，大家的选择都不变'
  if (changes.length === group.size) return '少了这条，' + group.size + ' 人都会改选'
  if (changes.length === 1) return '少了这条，只有' + name(w, changes[0][0]) + '会改选'
  return '少了这条，' + group.size + ' 人中有 ' + changes.length + ' 人会改选'
}

export function Influence({
  w,
  initial,
  advance,
  pin,
  board,
}: {
  w: Society
  initial: Delivery
  advance?: () => void
  pin: (edge: Delivery) => void
  board: '座位图' | '关系图'
}) {
  const [tail, setTail] = useState(initial)
  const [hop, setHop] = useState<number | null>(null)
  const top = useRef<HTMLDivElement>(null)
  const path = useMemo(
    () => (w.messages[tail.message]?.to.includes(tail.to) ? deliveryPath(w, tail) : []),
    [w, tail],
  )
  const cursor = hop ?? path.length - 1
  const edge = path[cursor]
  const group = useMemo(
    () => (edge ? messageImpacts(w, edge.message) : new Map<number, Impact>()),
    [w, edge?.message],
  )
  const result = edge && group.get(edge.to)
  useEffect(() => {
    const dialog = top.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }, [tail, hop])
  if (!edge || !result) return <p className="ri-pending">这一轮原始记录已删除，无法追溯。</p>
  const message = w.messages[edge.message],
    topic = message.topic
  const { forward, concurrent, earliest } = relatedDeliveries(w, edge)
  const summary = groupSummary(w, group)
  const sender = name(w, message.from, topic),
    receiver = name(w, edge.to)
  const first = w.messages[path[0].message]
  const previous = message.parent === null ? null : w.messages[message.parent]
  const inbox = w.messages.filter((m) => m.topic === topic && m.from !== edge.to && m.to.includes(edge.to))
  const people = new Set(
    w.messages.filter((m) => m.topic === topic).flatMap((m) => m.to.filter((i) => i !== m.from)),
  )
  function choose(next: Delivery | null) {
    if (!next) return
    setHop(null)
    setTail(next)
  }
  return (
    <div className="ri-view" ref={top}>
      <div className="ri-selects">
        <label>
          收件人
          <select value={edge.to} onChange={(e) => choose(highlightReceipt(w, topic, +e.target.value))}>
            {w.people
              .filter((p) => people.has(p.id) || p.id === edge.to)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          收到的消息
          <select value={message.id} onChange={(e) => choose({ message: +e.target.value, to: edge.to })}>
            {inbox.map((m) => (
              <option key={m.id} value={m.id}>
                第 {m.tick} 轮 · {name(w, m.from, topic)} · {m.text.slice(0, 26)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="ri-path-head">
        <span>{path.length > 1 ? '点名字，逐段看转发' : '消息路径'}</span>
        <button onClick={() => pin(edge)}>
          <MapPin size={14} />在{board}上看
        </button>
      </div>
      <div className="ri-path" role="group" aria-label="逐段查看传播路径">
        <span className="ri-start">
          <Portrait id={first.from} />
          {name(w, first.from, topic)}
        </span>
        {path.map((h, i) => {
          const from = w.messages[h.message].from
          return (
            <span className="ri-hop" key={h.message}>
              <ArrowRight size={17} />
              <button
                aria-label={'查看' + name(w, from, topic) + '发给' + name(w, h.to)}
                aria-pressed={i === cursor}
                onClick={() => setHop(i)}
              >
                <Portrait id={h.to} />
                {name(w, h.to)}
              </button>
            </span>
          )
        })}
      </div>
      <article className="ri-letter" aria-live="polite" aria-atomic="true">
        <h3>
          <Mail size={17} />
          {sender}发给{receiver}
          <small>
            第 {message.tick} 轮送达
            {result.status !== 'pending' &&
              result.status !== 'erased' &&
              ' · 第 ' + (message.tick + 1) + ' 轮读到'}
          </small>
        </h3>
        {previous && previous.kind !== 'lost' && previous.text !== message.text && (
          <p className="ri-old">上一版　{previous.text}</p>
        )}
        <p>
          <span>{message.signed ? '带签名' : message.change}</span>
          {message.text}
        </p>
        {earliest && message.origin !== null && (
          <div className="ri-earlier">
            <span>{receiver}之前已听过同一来源的消息</span>
            <button onClick={() => choose(earliest)}>
              看最早一条
              <ArrowRight size={13} />
            </button>
          </div>
        )}
      </article>
      <Assessment w={w} edge={edge} impact={result} advance={advance} />
      {concurrent.length > 0 && (
        <div className="ri-links">
          <h3>
            <Copy size={16} />
            {receiver}同一轮还收到 {concurrent.length} 条同源消息
          </h3>
          <div>
            {concurrent.map((next) => {
              const id = w.messages[next.message].from
              return (
                <button
                  key={next.message}
                  aria-label={'查看' + name(w, id, topic) + '的同源消息'}
                  onClick={() => choose(next)}
                >
                  <Portrait id={id} size={22} />
                  {name(w, id, topic)}
                  <ChevronRight size={14} />
                </button>
              )
            })}
          </div>
        </div>
      )}
      {group.size > 1 && (
        <div className="ri-links ri-others" role="group" aria-label="同一次群发的影响">
          <h3>
            <Route size={16} />
            {sender}这次发给了 {group.size} 人
          </h3>
          {summary && <p>{summary}</p>}
          <div>
            {[...group].map(([to, x]) => (
              <button
                key={to}
                aria-pressed={edge.to === to}
                data-decisive={x.status === 'tested' && x.kind === 'action'}
                aria-label={'改看' + name(w, to) + ' ' + ifRemoved(x)}
                onClick={() => choose({ message: message.id, to })}
              >
                <Portrait id={to} size={22} />
                {name(w, to)}
                <small>{ifRemoved(x)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {result.status !== 'pending' && (
        <div className="ri-links">
          <h3>
            <Forward size={16} />
            {receiver}
            {forward.length ? '接着发给了' : '到这一轮还没转发这条消息'}
          </h3>
          {!!forward.length && (
            <div>
              {forward.map((next) => (
                <button
                  key={next.message + '-' + next.to}
                  aria-label={'跟到' + name(w, next.to) + ' 第 ' + w.messages[next.message].tick + ' 轮'}
                  onClick={() => choose(next)}
                >
                  <Portrait id={next.to} size={22} />
                  {name(w, next.to)}
                  <small>第 {w.messages[next.message].tick} 轮</small>
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
