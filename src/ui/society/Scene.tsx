import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CheckCheck,
  ChartNoAxesCombined,
  ChevronRight as More,
  Footprints,
  Globe2,
  HeartHandshake,
  Lightbulb,
  MessageCircle,
  MessagesSquare,
  Radio,
  Telescope,
  UserRound,
  UsersRound,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import type { Mind, Society, Transmission } from '../../society/types.ts'
import { current, outcome } from '../../society/metrics.ts'
import { authorName, provenance } from '../../society/messages.ts'
import { Avatar } from '../Avatar.tsx'
import { Trajectory } from './Trajectory.tsx'
import { Action, Empty, Icon, PersonLabel, colorStyle, kinds, pc, stamp } from './controls.tsx'

const measures = [
  { id: 'know', name: '读过消息', icon: MessagesSquare, color: '#6950d2', desc: '已处理过该议题消息的人数' },
  { id: 'affirm', name: '私下相信', icon: Lightbulb, color: '#3671c1', desc: '相信程度高于 50% 的人数' },
  { id: 'acting', name: '', icon: Footprints, color: '#128275', desc: '选择这一做法的人数' },
  {
    id: 'doubtingAction',
    name: '其中存疑',
    icon: UsersRound,
    color: '#c4621d',
    desc: '作出这一选择的人中，对当前说法的相信程度低于 50% 的人数',
  },
] as const
export function Brief({
  w,
  topic,
  metrics,
  change,
}: {
  w: Society
  topic: number
  metrics: () => void
  change: (id: number) => void
}) {
  const issue = w.issues[topic]
  const f = current(w, topic)
  return (
    <div className="sx-intro">
      <section className={'sx-broadcast' + (issue.mechanism === 'commons' ? ' is-community' : '')}>
        <div className="sx-topic">
          <Radio size={16} />
          当前说法
          {w.issues.length > 1 && (
            <label className="sx-switch">
              议题 {topic + 1} / {w.issues.length}
              <ChevronDown size={13} />
              <select aria-label="当前议题" value={topic} onChange={(e) => change(+e.target.value)}>
                {w.issues.map((i) => (
                  <option value={i.id} key={i.id}>
                    {i.claim}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <p title={issue.claim}>“{issue.claim}”</p>
      </section>
      <section className="sx-measures sx-card" aria-label="社会指标">
        {measures.map(({ name, id, icon: Glyph, color, desc }) => (
          <button
            type="button"
            key={id}
            onClick={metrics}
            title={(name || issue.yes) + ' · ' + desc}
            style={colorStyle(color)}
          >
            <span>
              <Glyph size={16} />
              <em>{name || issue.yes}</em>
            </span>
            <strong>{f[id]}</strong>
            {id === 'doubtingAction' ? (
              f.acting > 0 && <small> / {f.acting}</small>
            ) : (
              <small> / {w.people.length}</small>
            )}
          </button>
        ))}
      </section>
    </div>
  )
}
function Scale({
  label,
  value,
  icon: Glyph,
  tint,
}: {
  label: string
  value: number
  icon: LucideIcon
  tint: string
}) {
  return (
    <div className="sx-layer" style={colorStyle(tint)}>
      <i>
        <Glyph size={16} />
      </i>
      <div>
        <b>
          {label}
          <strong>{pc(value, 1)}</strong>
        </b>
        <div className="sx-gauge">
          <div style={{ width: pc(value, 2) }} />
        </div>
      </div>
    </div>
  )
}
export function PrivateScales({ m }: { m: Mind }) {
  return (
    <>
      <Scale label="我相信的" icon={Lightbulb} value={m.belief} tint="#6746d1" />
      <Scale label="我认为别人相信的" icon={UsersRound} value={m.expectation} tint="#3172c8" />
    </>
  )
}
export function Profile({
  w,
  topic,
  focus,
  pick,
  detail,
  playAs,
  inspect,
}: {
  w: Society
  topic: number
  focus: number
  pick: (n: number) => void
  detail: () => void
  playAs: () => void
  inspect: (id: number) => void
}) {
  const p = w.people[focus]
  const m = p.minds[topic]
  const i = w.issues[topic]
  const known = p.memory.filter((l) => l.topic === topic)
  const latest = known.findLast((l) => !!l.side) ?? known.at(-1)
  const unread = p.inbox.filter((l) => l.topic === topic).length
  const conflict = m.act && m.heard > 0 && m.belief < 0.5
  const n = w.people.length
  return (
    <section className="sx-card sx-mind" aria-label="居民认知">
      <div className="sx-line sx-title">
        <h2>
          <Telescope size={19} />
          居民认知
        </h2>
        <div className="sx-actions">
          <Icon label="上一位居民" icon={ChevronLeft} onClick={() => pick((focus + n - 1) % n)} />
          <small>
            {focus + 1} / {n}
          </small>
          <Icon label="下一位居民" icon={ChevronRight} onClick={() => pick((focus + 1) % n)} />
        </div>
      </div>
      <div className="sx-person-row">
        <button className="sx-bio" onClick={detail}>
          <Avatar id={p.id} size={46} />
          <span>
            <b>
              {p.name}
              <ChevronRight size={15} />
            </b>
            <small>
              {p.role} · {p.neighborhood}
            </small>
          </span>
        </button>
        <Action icon={UserRound} onClick={playAs} compact>
          扮演
        </Action>
      </div>
      <div className="sx-layers">
        <div className="sx-layer" style={colorStyle('#188375')}>
          <i>
            <Globe2 size={16} />
          </i>
          <div>
            <b>
              客观事实<em>{i.onFile ? (i.truth ? '说法属实' : '说法不实') : '档案缺失'}</em>
            </b>
            <p title={i.fact}>{i.fact}</p>
          </div>
        </div>
        <div className="sx-layer" style={colorStyle('#6b68a3')}>
          <i>
            <MessageCircle size={16} />
          </i>
          <div>
            <b>
              我知道的
              <small>
                {m.voices} 个发言者 · {m.sources} 个可辨来源
              </small>
            </b>
            {latest ? (
              <button className="sx-heard" onClick={() => inspect(latest.id)} title={latest.text}>
                {authorName(w, latest.from)}说，{latest.text}
              </button>
            ) : (
              <p>
                {unread
                  ? `有 ${unread} 条消息待阅读`
                  : m.heard
                    ? '曾经听过，已不在记忆里'
                    : '还未听说这个消息'}
              </p>
            )}
          </div>
        </div>
        <PrivateScales m={m} />
        <div
          className={'sx-layer sx-choice' + (conflict ? ' is-conflict' : '')}
          style={colorStyle(conflict ? '#ac4f0d' : '#147669')}
        >
          <i>
            <Footprints size={17} />
          </i>
          <div>
            <b>
              我的行动<em>{w.tick > i.opened && m.heard ? (m.act ? i.yes : i.no) : '待决定'}</em>
            </b>
            <p title={m.reason}>{m.reason}</p>
          </div>
        </div>
      </div>
    </section>
  )
}

export function MessageLine({
  w,
  m,
  click,
  selected,
}: {
  w: Society
  m: Transmission
  click: () => void
  selected?: boolean
}) {
  return (
    <button type="button" className="sx-message-row" aria-current={selected || undefined} onClick={click}>
      <span className="sx-message-by">
        <PersonLabel world={w} id={m.from} size={23} />
        <span className={'sx-chip sx-' + m.kind}>{kinds[m.kind]}</span>
        {m.signed && <CheckCheck size={16} color="#137868" aria-label="带核验签名" />}
        <small>{stamp(m.tick)}</small>
      </span>
      <span className="sx-snippet">{m.text}</span>
    </button>
  )
}
export function PersonInfo({
  w,
  topic,
  id,
  inspect,
  rewind,
}: {
  w: Society
  topic: number
  id: number
  inspect: (id: number) => void
  rewind: (to: number) => void
}) {
  const p = w.people[id],
    m = p.minds[topic],
    evidence = provenance(w, id, topic)
  const traits = {
    extraversion: '外向',
    skepticism: '怀疑',
    conformity: '从众',
    honesty: '诚实',
    emotion: '情绪敏感',
    interest: '利益偏好',
    memory: '记忆倾向',
  }
  const memory = p.memory.filter((r) => r.topic === topic)
  const letters = p.inbox.filter((r) => r.topic === topic)
  const org = w.groups.find((g) => g.id === p.organization)
  return (
    <div className="sx-stack sx-pad">
      <div className="sx-bio">
        <Avatar id={id} size={55} />
        <span>
          <b>{p.name}</b>
          <small>
            {p.role} · {p.neighborhood} · {p.interest}
          </small>
        </span>
      </div>
      <div className="sx-tags">
        {Object.entries(traits).map(([k, label]) => (
          <span key={k}>
            {label} {pc(p.traits[k as keyof typeof traits])}
          </span>
        ))}
      </div>
      <Trajectory w={w} topic={topic} id={id} rewind={rewind} />
      <h3>当下的判断 · {stamp(w.tick)}</h3>
      <p className="sx-prose">
        {m.reason}。<br />
        估计群体预期时参考了 {m.peerCount} 人。行动得分 {pc(m.score, 1)}，阈值 {pc(m.threshold, 1)}。
        {m.term !== null ? '把“开放”理解为直接入场的倾向为 ' + pc(m.term) + '。' : ''}
        {m.prompt.mechanism === 'join' ? '参加意愿为 ' + pc(m.desire) + '。' : ''}
      </p>
      <p className="sx-note">
        记忆中有 {m.voices} 个发言者，{m.sources} 个可辨来源，按 {m.assumed}{' '}
        份有署名的证据计入判断。外部账本记录 {evidence.origins} 个独立来源。未署名的转述会一并降权。
      </p>
      <h3>
        <HeartHandshake size={17} />
        社会关系
      </h3>
      <p className="sx-prose">
        {org ? '加入 ' + org.name : '尚未加入组织'}，
        {p.delegate !== null ? '提名 ' + w.people[p.delegate].name + ' 为代表' : '尚未提名代表'}。
      </p>
      <div className="sx-tags">
        {p.contacts.map((c) => (
          <span key={c.id}>
            {c.name} · {c.excluded ? '排斥' : c.allied ? '盟友' : c.kind} {pc(c.trust)}
          </span>
        ))}
      </div>
      <h3>
        <Waypoints size={17} />
        个人记忆
        <small>
          已处理 {m.heard} 条 · 容量 {w.rules.capacity}
        </small>
      </h3>
      <div>
        {memory.length ? (
          [...memory]
            .reverse()
            .map((r) => (
              <MessageLine key={r.id} w={w} m={{ ...w.messages[r.id], ...r }} click={() => inspect(r.id)} />
            ))
        ) : (
          <Empty>本议题暂无个人记忆</Empty>
        )}
      </div>
      {!!letters.length && (
        <>
          <h3>
            未读消息<small>{letters.length} 条</small>
          </h3>
          <div>
            {letters.map((r) => (
              <MessageLine key={r.id} w={w} m={{ ...w.messages[r.id], ...r }} click={() => inspect(r.id)} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
export function Results({
  w,
  topic,
  browse,
  inspect,
}: {
  w: Society
  topic: number
  browse: () => void
  inspect: (id: number) => void
}) {
  const frames = w.timeline.filter((f) => f.topic === topic)
  const latest = w.messages
    .filter((m) => m.topic === topic)
    .slice(-3)
    .reverse()
  const f = current(w, topic)
  return (
    <div className="sx-observe">
      <section className="sx-card sx-stack sx-pad">
        <div className="sx-line">
          <h2>
            <ChartNoAxesCombined size={18} />
            信念与行动
          </h2>
          <small>人数 · {stamp(w.tick)}</small>
        </div>
        <p className="sx-prose">{outcome(w, topic)}</p>
        <div className="sx-plot" role="img" aria-label="逐步相信人数和行动人数对照">
          {Array.from({ length: w.config.duration - w.issues[topic].opened + 1 }, (_, i) => {
            const f = frames[i]
            const t = i + w.issues[topic].opened
            return (
              <span key={i} title={f ? `${stamp(t)}，相信 ${f.affirm} 人，行动 ${f.acting} 人` : stamp(t)}>
                <b style={{ height: pc((f?.affirm ?? 0) / w.people.length) }} />
                <i style={{ height: pc((f?.acting ?? 0) / w.people.length) }} />
                <small>{t % Math.max(1, Math.ceil(w.config.duration / 12)) === 0 ? t : ''}</small>
              </span>
            )
          })}
        </div>
        <div className="sx-line">
          <div className="sx-legend">
            <span>
              <i style={colorStyle('#7454da')} />
              相信 {f.affirm} 人
            </span>
            <span>
              <i style={colorStyle('#199886')} />
              行动 {f.acting} 人
            </span>
          </div>
          <small>误判多数 {f.wrongMajority} 人</small>
        </div>
      </section>
      <section className="sx-card sx-recent">
        <div className="sx-line">
          <h2>
            <Waypoints size={18} />
            最新消息
          </h2>
          <button className="sx-link" onClick={browse}>
            查看溯源
            <More size={15} />
          </button>
        </div>
        {latest.map((m) => (
          <MessageLine key={m.id} w={w} m={m} click={() => inspect(m.id)} />
        ))}
      </section>
    </div>
  )
}
