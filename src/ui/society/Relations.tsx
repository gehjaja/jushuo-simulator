import { useState } from 'react'
import { ArrowRight, Crown, HeartHandshake, History, Network, UserMinus, UsersRound } from 'lucide-react'
import { current } from '../../society/metrics.ts'
import { sign } from '../../society/parallel.ts'
import type { Society } from '../../society/types.ts'
import { Action, Empty, PersonLabel, pc, stamp } from './controls.tsx'
import { ChoosePerson } from './Sources.tsx'
import { Avatar } from '../Avatar.tsx'

export function Relations({
  w,
  topic,
  person,
  choose,
  detail,
}: {
  w: Society
  topic: number
  person: number
  choose: (id: number) => void
  detail: () => void
}) {
  const f = current(w, topic)
  const p = w.people[person]
  const [kind, setKind] = useState('all')
  const [count, more] = useState(40)
  const events = w.events
    .filter(
      (e) =>
        kind === 'all' ||
        (kind === 'organization'
          ? e.group !== undefined
          : kind === 'self'
            ? e.other === person || e.actor === person
            : kind === e.kind),
    )
    .reverse()
  return (
    <div className="sx-stack">
      <section className="sx-card sx-social-counts">
        {[
          [Network, '居民组织', f.groups],
          [HeartHandshake, '结盟关系', f.alliances],
          [UserMinus, '个人排斥', f.excluded],
          [UsersRound, '敌对关系', f.conflicts],
          [HeartHandshake, '平均信任', pc(f.meanTrust, 1)],
        ].map(([icon, name, num]) => {
          const Glyph = icon as typeof Network
          return (
            <div key={String(name)}>
              <small>
                <Glyph size={16} />
                {String(name)}
              </small>
              <b>{String(num)}</b>
            </div>
          )
        })}
      </section>
      <div className="sx-groups">
        <div className="sx-stack">
          <section className="sx-card sx-stack sx-pad">
            <div className="sx-line">
              <h2>
                <UsersRound size={19} />
                居民组织
              </h2>
              <small>
                {w.groups.length} 个组织 · {f.groupExclusions} 项集体排斥
              </small>
            </div>
            {w.groups.map((g) => (
              <div className="sx-club" key={g.id}>
                <div className="sx-line">
                  <b>{g.name}</b>
                  <small>
                    {g.members.length} 人 · {stamp(g.created)} 成立
                  </small>
                </div>
                <div className="sx-faces">
                  {g.members.map((i) => (
                    <button
                      key={i}
                      aria-label={'查看成员 ' + w.people[i].name}
                      onClick={() => choose(i)}
                      title={w.people[i].name}
                      aria-pressed={i === person}
                    >
                      <Avatar id={i} size={28} />
                    </button>
                  ))}
                </div>
                <small>
                  <Crown size={15} /> 代表 {w.people[g.leader].name} · 主要兴趣为{g.interest}
                </small>
                {!!g.barred.length && (
                  <small>暂停邀请 {g.barred.map((id) => w.people[id].name).join('、')}</small>
                )}
              </div>
            ))}
            {w.groups.length === 0 && <Empty social>还没有至少三人相互推举成团</Empty>}
            <p className="sx-note">
              居民依据自己的信任与利益选择合作人。沿着相互推举的关系能连起三人，就会成立组织。
              超过半数成员拒绝联系同一名外部居民时，组织下一步暂停邀请此人。每步重新计票，私人联系由各人决定。
            </p>
          </section>
          <section className="sx-card sx-pad sx-stack">
            <h2>
              <Crown size={18} />
              意见领袖
            </h2>
            {f.leaders.length === 0 ? (
              <Empty social>暂时没有提名</Empty>
            ) : (
              f.leaders.slice(0, 5).map(({ id, votes }) => (
                <button className="sx-line sx-vote" onClick={() => choose(id)} key={id}>
                  <PersonLabel world={w} id={id} />
                  <span>
                    <i style={{ width: pc(votes / f.leaders[0].votes) }} />
                  </span>
                  <small>{votes} 票</small>
                </button>
              ))
            )}
            <small>每人至多提名一位自己信任的联系人。</small>
          </section>
        </div>
        <section className="sx-card sx-stack sx-pad">
          <div className="sx-line">
            <h2>
              <HeartHandshake size={18} />
              有向信任
            </h2>
            <ChoosePerson w={w} person={person} select={choose} label="选择关系起点" />
          </div>
          <div className="sx-line">
            <div className="sx-bio">
              <Avatar id={p.id} size={41} />
              <span>
                <b>{p.name}</b>
                <small>
                  {p.interest} · {p.contacts.length} 位联系人
                </small>
              </span>
            </div>
            <Action compact onClick={detail}>
              个人档案
              <ArrowRight size={14} />
            </Action>
          </div>
          <p className="sx-note">
            以下为{p.name}对他人的信任。每行的变化值与初始值比较。点选对方可查看反方向的关系。
          </p>
          <div className="sx-contacts">
            {[...p.contacts]
              .sort((a, b) => b.trust - a.trust)
              .map((c) => {
                const delta = Math.round(1000 * (c.trust - c.initial)) / 10
                return (
                  <button key={c.id} onClick={() => choose(c.id)}>
                    <PersonLabel world={w} id={c.id} size={30} />
                    <span className="sx-trust">
                      <i
                        style={{
                          width: pc(c.trust),
                          background:
                            c.kind === '敌对' ? '#d95d68' : c.kind === '朋友' ? '#28a895' : '#9ca1bc',
                        }}
                      />
                    </span>
                    <b>{pc(c.trust)}</b>
                    <small className={delta < 0 ? 'sx-down' : delta > 0 ? 'sx-up' : ''}>{sign(delta)}</small>
                    <span
                      className={
                        'sx-chip ' +
                        (c.excluded || c.kind === '敌对' ? 'sx-edit' : c.allied ? 'sx-check' : '')
                      }
                    >
                      {c.excluded ? '排斥' : c.allied ? '结盟' : c.kind}
                    </span>
                  </button>
                )
              })}
            {!p.contacts.length && <Empty social>当前尚无联系人</Empty>}
          </div>
          <small>信任变化的单位为百分点。结盟、敌对和排斥均按有向关系计。</small>
        </section>
        <section className="sx-card sx-stack sx-pad">
          <div className="sx-line">
            <h2>
              <History size={18} />
              演化记录
            </h2>
            <select
              aria-label="筛选社会事件"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value)
                more(40)
              }}
            >
              <option value="all">全部事件</option>
              <option value="organization">组织变动</option>
              <option value="self">关于{p.name}</option>
              {[...new Set(w.events.map((e) => e.kind))].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="sx-history">
            {events.slice(0, count).map((e, i) => (
              <div key={i}>
                <div className="sx-line">
                  <b>{e.kind}</b>
                  <small>{stamp(e.tick)}</small>
                </div>
                {e.actor !== undefined && e.group === undefined && (
                  <button className="sx-link" onClick={() => choose(e.actor!)}>
                    {w.people[e.actor].name}
                    {e.other !== undefined && (
                      <>
                        {' '}
                        <ArrowRight size={14} /> {w.people[e.other].name}
                      </>
                    )}
                  </button>
                )}
                <p>{e.text}</p>
              </div>
            ))}
            {!events.length && <Empty>还没有此类事件</Empty>}
            {count < events.length && (
              <button className="sx-link" onClick={() => more(count + 40)}>
                再显示 40 条
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
