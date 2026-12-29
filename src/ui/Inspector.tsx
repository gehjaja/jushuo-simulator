import { useState } from 'react'
import { ArrowRight, ChevronRight, GitFork, Inbox, Info, UsersRound } from 'lucide-react'
import type { Entry, World, Traits } from '../core/types.ts'
import { distortion } from '../core/content.ts'
import { measure, trace, explainSelection } from '../core/metrics.ts'
import { Avatar } from './Avatar.tsx'
import { SlotTable } from './Forms.tsx'
import { LogItem } from './Dashboard.tsx'
import { actionNames, pct, tickText } from './common.tsx'

const labels: Record<keyof Traits, string> = {
  extraversion: '外向',
  skepticism: '怀疑',
  conformity: '从众',
  honesty: '诚实',
  emotion: '情绪敏感',
  memory: '记忆',
  interest: '利益',
}
const decisions = { doubt: '质疑', sharing: '转发', mutation: '篡改' }

function EvidenceDetails({ entry, world }: { entry: Entry; world: World }) {
  const info = entry.evidence
  if (!info) return null
  const choice = explainSelection(world, entry)
  return (
    <details className="evidence">
      <summary>规则判定依据</summary>
      <p>
        情绪强度 {pct(entry.mood)} · {info.conflict ? '存在冲突' : '没有冲突'} ·{' '}
        {info.keepPrior ? '保留上次信念' : '采用当前消息'}
      </p>
      {info.trials.length > 0 && (
        <>
          <p>
            来源信任 {info.trust === null ? '48%（默认）' : pct(info.trust)} · 权威印象{' '}
            {info.authority === null ? '32%（默认）' : pct(info.authority)}
          </p>
          <table>
            <thead>
              <tr>
                <th>判定</th>
                <th>概率</th>
                <th>抽样值</th>
                <th>触发</th>
              </tr>
            </thead>
            <tbody>
              {info.trials.map((t) => (
                <tr key={t.kind}>
                  <td>{decisions[t.kind]}</td>
                  <td>{pct(t.probability, 2)}</td>
                  <td>{pct(t.draw, 2)}</td>
                  <td>{t.draw < t.probability ? '是' : '否'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>抽样值小于居民个人概率时触发。{entry.model ? '此处为规则初判，最终措辞可能由模型调整。' : ''}</p>
        </>
      )}
      {info.archived && <p>此次改写沿用旧版快照中保存的措辞。回到改写之前创建分支可用现行规则重新推演。</p>}
      {info.evolution && (
        <div className="rule-detail">
          <strong>改写抽样</strong>
          <p>{info.evolution.detail}</p>
          {info.evolution.pool.length > 0 && (
            <p>
              候选 {info.evolution.pool.length} 项 · 入选权重{' '}
              {info.evolution.pool.find((item) => item.id === info.evolution?.rule)?.weight} /{' '}
              {info.evolution.pool.reduce((s, item) => s + item.weight, 0)} · 抽样值{' '}
              {pct(info.evolution.draw, 2)}
            </p>
          )}
          {choice && (
            <>
              <p>候选权重　{choice.options.map((c) => c.label + ' × ' + c.weight).join('、')}</p>
              {choice.possibilities > 1 && (
                <p>
                  该规则下有 {choice.possibilities} 种组合。已触发改写时，抽中本次组合的概率为{' '}
                  {pct(choice.probability, 2)}。
                </p>
              )}
            </>
          )}
        </div>
      )}
    </details>
  )
}

export function ResidentDetails({
  world,
  topic,
  id,
  showPath,
  inspect,
}: {
  world: World
  topic: number
  id: number
  showPath: (id: number) => void
  inspect: (e: Entry) => void
}) {
  const [tab, setTab] = useState('belief')
  const p = world.residents[id]
  const belief = p.beliefs[topic]
  const pending = p.inbox.map((i) => world.messages[i]).filter((m) => m.topic === topic)
  const known = belief && world.messages[belief.message]
  const entries = world.log.filter((e) => e.topic === topic && e.actor === id).reverse()
  return (
    <div className="panel-body resident-panel">
      <div className="identity">
        <Avatar id={id} size={62} />
        <div>
          <h3>
            {p.name} <small>{p.role}</small>
          </h3>
          <div className="tags">
            {p.tags.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="segmented inspector-tabs">
        <button aria-pressed={tab === 'belief'} onClick={() => setTab('belief')}>
          信念与记忆
        </button>
        <button aria-pressed={tab === 'traits'} onClick={() => setTab('traits')}>
          性格属性
        </button>
        <button aria-pressed={tab === 'ties'} onClick={() => setTab('ties')}>
          社交关系
        </button>
      </div>
      {tab === 'belief' && (
        <>
          <h3>当前信念{belief && <small>确信度 {pct(belief.confidence)}</small>}</h3>
          {known ? (
            <div className="subpanel">
              <p className="statement">{known.text}</p>
              <SlotTable content={known} />
              <button className="text-btn accent" onClick={() => showPath(known.id)}>
                <GitFork />
                追溯传播链 <ChevronRight />
              </button>
            </div>
          ) : (
            <p className="note">
              {pending.length ? '消息已送达，将在下一步形成判断。' : '尚未收到此事件的任何消息。'}
            </p>
          )}
          <h3>
            <Inbox size={17} />
            待处理收件箱 <small>{pending.length} 条</small>
          </h3>
          {pending.length ? (
            pending.map((m) => (
              <button className="entry-link" key={m.id} onClick={() => showPath(m.id)}>
                <div>
                  <strong>来自{world.residents[m.from].name}</strong>
                  <p>{m.text}</p>
                </div>
                <ChevronRight size={16} />
              </button>
            ))
          ) : (
            <p className="note">没有待处理的消息</p>
          )}
          {p.agenda?.length ? (
            <>
              <h3>
                事前已知日程 <small>{p.agenda.length} 项</small>
              </h3>
              <div className="subpanel">
                {p.agenda.map((a, i) => (
                  <p key={i}>
                    {a.time} · {a.venue} · {a.organizer} · {a.activity}
                  </p>
                ))}
              </div>
            </>
          ) : world.config.knowledge ? (
            <p className="note">事前没有已知日程</p>
          ) : null}
          <h3>个人决策</h3>
          {entries.map((e) => (
            <LogItem key={e.tick + '-' + e.action} world={world} entry={e} onClick={() => inspect(e)} />
          ))}
          {!entries.length && <p className="note">暂无决策记录</p>}
        </>
      )}
      {tab === 'traits' && (
        <>
          <h3>
            当前情绪强度 <small>{pct(p.mood)}</small>
          </h3>
          <div className="meter">
            <i style={{ width: pct(p.mood) }} />
          </div>
          <h3>主驱动属性</h3>
          {(Object.entries(p.traits) as [keyof Traits, number][]).map(([key, value]) => (
            <div key={key}>
              {key === 'memory' && <h3>弱权重属性</h3>}
              <div className="trait">
                <span>{labels[key]}</span>
                <div className="meter">
                  <i style={{ width: pct(value) }} />
                </div>
                <b>{pct(value, 0)}</b>
              </div>
            </div>
          ))}
          <p className="note">
            情绪随每次接收变化。记忆只轻微提高保留原有信念的倾向，利益只轻微影响转发与改写。
          </p>
        </>
      )}
      {tab === 'ties' && (
        <>
          <h3>
            <UsersRound size={17} />
            有向关系 <small>共 {p.relations.length} 人</small>
          </h3>
          <p className="note">下表是{p.name}对他人的信任。反向关系独立计算。</p>
          <div className="ties">
            {[...p.relations]
              .sort((a, b) => b.trust - a.trust)
              .map((r) => (
                <div key={r.to}>
                  <Avatar id={r.to} size={28} />
                  <b>{world.residents[r.to].name}</b>
                  <small>{r.kind}</small>
                  <span>
                    {pct(r.initialTrust)} <ArrowRight size={13} /> {pct(r.trust)}
                  </span>
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  )
}

export function PathDetails({ world, id, entry }: { world: World; id: number; entry?: Entry }) {
  const [target, setTarget] = useState(id)
  const messages = trace(world, target)
  const current = world.messages[target],
    root = world.topics[current.topic]
  const delta = distortion(root, current)
  const fields = entry?.outputs.length ? entry.outputs : entry?.inputs
  return (
    <div className="panel-body">
      {entry && (
        <div className={'subpanel decision ' + entry.action}>
          <h3>
            <Avatar id={entry.actor} size={30} />
            {world.residents[entry.actor].name}
            <span className="action">{actionNames[entry.action]}</span>
            <small>{tickText(entry.tick)}</small>
          </h3>
          <p>{entry.reason}</p>
          <p className="note">
            确信度 {pct(entry.confidence)} · 信任变化 {entry.trustDelta > 0 ? '+' : ''}
            {entry.trustDelta.toFixed(3)}
            {entry.model ? ' · 已记录模型调用' : ''}
          </p>
          <EvidenceDetails entry={entry} world={world} />
          {fields && fields.length > 1 && (
            <div className="targets">
              {fields.map((i) => (
                <button key={i} aria-pressed={target === i} onClick={() => setTarget(i)}>
                  {entry.outputs.length
                    ? '发给' + world.residents[world.messages[i].to].name
                    : '来自' + world.residents[world.messages[i].from].name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <h3>
        传播链{' '}
        <small>
          {current.hop} 跳 · 失真度 {pct(delta.score, 2)}
        </small>
      </h3>
      <div className="path-history">
        {messages.map((m) => (
          <div key={m.id}>
            <Avatar id={m.to} size={34} />
            <div className="path-step">
              <b>{world.residents[m.to].name}</b>
              <time>{tickText(m.tick)}</time>
              <p className={m.mutation ? 'alteration' : ''}>
                {m.hop === 0 ? '事件源' : world.residents[m.from].name + ' · ' + (m.mutation || '原样转发')}
              </p>
              {(m.mutation || !m.hop) && <p>{m.text}</p>}
            </div>
          </div>
        ))}
      </div>
      <h3>与原文核对</h3>
      <p className="note">橙色槽位与原始事件不同</p>
      <SlotTable content={current} original={root} />
      <p className="note">
        核心槽位偏离 {pct(delta.slots)} · 修饰词膨胀 {pct(delta.inflation)} · 跳数得分 {pct(delta.distance)}
      </p>
    </div>
  )
}

export function MetricDetails({
  world,
  topic,
  showPath,
}: {
  world: World
  topic: number
  showPath: (id: number) => void
}) {
  const m = measure(world, topic)
  const population = world.config.population
  const rows = [
    ['到达人数', m.reached + ' / ' + population],
    ['消息投递', m.deliveries + ' 次'],
    ['平均失真率', pct(m.distortion, 2)],
    ['槽位偏离度', pct(m.slotDeviation, 2)],
    ['版本树变异占比', pct(m.changedShare, 2)],
    ['平均信任变化', (m.trustChange > 0 ? '+' : '') + m.trustChange.toFixed(5)],
  ]
  return (
    <div className="panel-body">
      <div className="detail-grid">
        {rows.map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <h3>
        版本分布 <small>{m.variants.length} 个版本</small>
      </h3>
      <p className="note">按槽位和修饰词归并，含事件源。每条可追溯到该版本的首次投递。</p>
      {m.variants.map((v, i) => (
        <button key={v.message} className="version" onClick={() => showPath(v.message)}>
          <span>
            <b>V{i + 1}</b>
            {v.audience} 人 · {v.count} 份<ChevronRight size={15} />
          </span>
          <p>{v.text}</p>
          <div className="meter">
            <i style={{ width: pct(v.count / (m.deliveries + 1)) }} />
          </div>
        </button>
      ))}
      <h3>
        <Info size={17} />
        指标口径
      </h3>
      <div className="explanation">
        <p>到达率按收到消息的不同居民计数，包含事件源。平均信任度覆盖全网有向边，变化量相对初始值。</p>
        <p>
          单条失真度 = 70% × 不同槽位数 ÷ 4 + 20% × 新增修饰词数 ÷ 4 + 10% × 跳数 ÷ 10。各分项限定在 0 到 1
          之间。
        </p>
        <p>
          平均失真率和槽位偏离度以实际投递次数为分母。版本树变异占比表示其中槽位或修饰词异于原文的比例，均不计根消息。
        </p>
      </div>
    </div>
  )
}
