import { useState } from 'react'
import {
  ArrowRight,
  BookMarked,
  CheckCheck,
  FileQuestion,
  MessagesSquare,
  MessageSquareQuote,
  Search,
  ShieldCheck,
  UsersRound,
  Waypoints,
} from 'lucide-react'
import { authorName, provenance, trace } from '../../society/messages.ts'
import type { Society } from '../../society/types.ts'
import { Action, Empty, PersonLabel, kinds, pc, stance, stamp } from './controls.tsx'
import { MessageLine } from './Scene.tsx'

export function ChoosePerson({
  w,
  person,
  select,
  label = '选择人物',
}: {
  w: Society
  person: number
  select: (id: number) => void
  label?: string
}) {
  return (
    <select aria-label={label} value={person} onChange={(e) => select(+e.target.value)}>
      {w.people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  )
}
function ProofTable({
  w,
  topic,
  person,
  choose,
  filter,
}: {
  w: Society
  topic: number
  person: number
  choose: (id: number) => void
  filter: () => void
}) {
  const p = w.people[person],
    m = p.minds[topic]
  const stats = provenance(w, person, topic)
  return (
    <section className="sx-card sx-pad sx-stack" aria-label="来源核对">
      <div className="sx-line">
        <h2>
          <UsersRound size={18} />
          来源核对
        </h2>
        <ChoosePerson w={w} person={person} select={choose} label="核对收件人" />
      </div>
      <div className="sx-numbers">
        {[
          [stats.receipts, '收到说法'],
          [stats.senders, '发言者'],
          [stats.origins, '独立来源'],
        ].map(([num, title]) => (
          <div key={title}>
            <strong>{num}</strong>
            <small>{title}</small>
          </div>
        ))}
      </div>
      <p className="sx-note">
        以上按完整传播链统计，包含未读的说法。
        {stats.missing ? '其中 ' + stats.missing + ' 份的原始来源已丢失。' : ''}个人记忆里还能辨认 {m.sources}{' '}
        个来源，相信程度为 {pc(m.belief, 1)}。
      </p>
      <div className="sx-list">
        {stats.echoes.map(({ origin, senders }) => (
          <div className="sx-echo" key={origin}>
            <div className="sx-line">
              <PersonLabel id={origin} world={w} />
              <small>{senders.length} 位发言者</small>
            </div>
            <p>{senders.map((i) => authorName(w, i)).join('、')}</p>
          </div>
        ))}
      </div>
      {stats.largestEcho > 1 && (
        <p className="sx-highlight">
          <MessagesSquare size={17} />
          至少 {stats.largestEcho} 位发言者的消息可以追溯到同一个来源。
        </p>
      )}
      <Action onClick={filter} icon={Search}>
        只看{p.name}收到的消息
      </Action>
    </section>
  )
}
type Props = {
  w: Society
  topic: number
  person: number
  choose: (id: number) => void
  id: number | null
  inspect: (id: number, scroll?: boolean) => void
  follow: (id: number) => void
  example: () => void
}
export function Sources({ w, topic, person, choose, id, inspect, example, follow }: Props) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(35)
  const messages = w.messages.filter((m) => m.topic === topic).reverse()
  const filtered = messages.filter(
    (m) =>
      (filter === 'all' ||
        (filter === 'inbox' && m.to.includes(person)) ||
        (filter === 'proof' && m.signed) ||
        filter === m.kind) &&
      (m.text + authorName(w, m.from) + ' #' + (m.id + 1)).includes(query.trim()),
  )
  const selected =
    messages.find((l) => l.id === id) ?? filtered.find((l) => l.hop > 0) ?? filtered[0] ?? messages[0]
  if (!selected) return <Empty>这个议题还没有传播记录</Empty>
  const { path, reviews, children, replies } = trace(w, selected.id)
  const evidence = reviews.filter(
    (r) => r.proof !== undefined || r.reaction === '质疑' || r.reaction === '缺档',
  )
  const crossRefs = [
    ...new Set([
      ...(selected.reference !== null ? [selected.reference] : []),
      ...children.map((m) => m.id),
      ...replies.map((m) => m.id),
    ]),
  ].filter((v) => v !== selected.id)
  function change(kind: string) {
    setFilter(kind)
    setLimit(35)
    setQuery('')
    const m = messages.find(
      (m) =>
        kind === 'all' ||
        (kind === 'inbox' && m.to.includes(person)) ||
        (kind === 'proof' && m.signed) ||
        m.kind === kind,
    )
    if (m) inspect(m.id, false)
  }
  return (
    <div className="sx-sources">
      <section className="sx-card sx-stream">
        <div className="sx-line">
          <h2>
            <BookMarked size={18} />
            消息记录
          </h2>
          <small>{filtered.length} 条</small>
        </div>
        <div className="sx-inline">
          <input
            aria-label="搜索消息"
            placeholder="搜索人名、原文或编号"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select aria-label="消息类型" value={filter} onChange={(e) => change(e.target.value)}>
            {[
              ['all', '全部'],
              ['inbox', '本人收件'],
              ['claim', '首发'],
              ['edit', '改写'],
              ['challenge', '质疑'],
              ['proof', '已核验'],
              ['share', '转述'],
              ['lost', '缺档'],
            ].map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </div>
        {filter === 'inbox' && (
          <span className="sx-inline">
            <small>收件人</small>
            <ChoosePerson w={w} person={person} label="来源列表收件人" select={choose} />
          </span>
        )}
        <div className="sx-scroll">
          {filtered.slice(0, limit).map((m) => (
            <MessageLine key={m.id} w={w} m={m} selected={m.id === selected.id} click={() => inspect(m.id)} />
          ))}
          {filtered.length > limit && (
            <button onClick={() => setLimit(limit + 40)} className="sx-link">
              再显示 40 条
            </button>
          )}
          {!filtered.length && <Empty>没有匹配的消息</Empty>}
        </div>
      </section>
      <section className="sx-card sx-pad sx-stack sx-chain" aria-label="消息链">
        <div className="sx-line">
          <h2>
            <Waypoints size={19} />
            消息链
          </h2>
          <small>
            #{selected.id + 1} · 转述 {selected.hop} 跳
          </small>
        </div>
        {selected.to.some((to) => to !== selected.from) && (
          <button className="ri-open" aria-haspopup="dialog" onClick={() => follow(selected.id)}>
            查看这条的影响
            <ArrowRight size={15} />
          </button>
        )}
        <div className="sx-source-label">
          <span>原始来源</span>
          <PersonLabel world={w} id={selected.origin} />
          <small>消息标注的来源为 {selected.source === null ? '未知' : authorName(w, selected.source)}</small>
        </div>
        <div className="sx-path">
          {path.map((m) => {
            const own = reviews.filter((r) => r.message === m.id)
            const scores = [...new Map(own.map((r) => [r.actor, r.credibility])).values()]
            const avg = scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : null
            return (
              <div className={'sx-step' + (m.id === selected.id ? ' is-chosen' : '')} key={m.id}>
                <i>{m.hop}</i>
                <div>
                  <div className="sx-line">
                    <button className="sx-link" onClick={() => inspect(m.id)}>
                      <PersonLabel world={w} id={m.from} />
                    </button>
                    <span className={'sx-chip sx-' + m.kind}>{m.change}</span>
                    <small>{stamp(m.tick)}</small>
                  </div>
                  <p className="sx-prose">{m.text}</p>
                  <div className="sx-footnote">
                    <span>{stance(m.side)}</span>
                    <span>
                      #{m.id + 1} · {m.to.length} 人接收
                    </span>
                    <span>平均可信度 {avg === null ? '待读取' : pc(avg, 1)}</span>
                    {m.signed && (
                      <span>
                        <CheckCheck size={15} /> 记录签名{m.asOf !== undefined ? ' · ' + stamp(m.asOf) : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        {!!selected.to.length && (
          <div className="sx-inline sx-wrap-row">
            <small>收件人</small>
            {selected.to.map((i) => (
              <button key={i} className="sx-tip" aria-pressed={person === i} onClick={() => choose(i)}>
                {w.people[i].name}
              </button>
            ))}
          </div>
        )}
        <h3>
          <ShieldCheck size={17} />
          质疑与查证<small>整条链 · {evidence.length} 条</small>
        </h3>
        {evidence.length === 0 ? (
          <Empty>还没有质疑或核验回执</Empty>
        ) : (
          <div className="sx-checks">
            {evidence.map((r, i) => (
              <div className="sx-line" key={i}>
                <PersonLabel world={w} id={r.actor} size={22} />
                <span>
                  {r.reaction} #{r.message + 1}
                </span>
                <small>
                  {stamp(r.tick)} · {pc(r.credibility)}
                </small>
                {r.proof !== undefined && (
                  <button onClick={() => inspect(r.proof!)} className="sx-link">
                    回执 #{r.proof + 1}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {crossRefs.length > 0 && (
          <>
            <h3>
              <MessageSquareQuote size={17} />
              相关消息
            </h3>
            <div className="sx-tags">
              {crossRefs.map((v) => (
                <button key={v} className="sx-tip" onClick={() => inspect(v)}>
                  #{v + 1} {kinds[w.messages[v].kind]} <ArrowRight size={12} />
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      <div className="sx-stack">
        <ProofTable w={w} topic={topic} person={person} choose={choose} filter={() => change('inbox')} />
        <section className="sx-card sx-stack sx-pad">
          <h3>
            <FileQuestion size={18} />
            五个人说，算几份证据？
          </h3>
          <p className="sx-prose">打开固定示例，沿五条转述路径检查共同来源。原实验会保留在存档中。</p>
          <Action icon={Waypoints} onClick={example}>
            打开同源示例
          </Action>
        </section>
      </div>
    </div>
  )
}
