import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCheck,
  DoorOpen,
  Footprints,
  History,
  Inbox,
  NotebookText,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { enact, type PrivateView } from '../../society/access.ts'
import type { PlayerMove, Reading } from '../../society/types.ts'
import { Avatar } from '../Avatar.tsx'
import { Action, Empty, Message, kinds, pc, stance, stamp } from './controls.tsx'
import { PrivateScales } from './Scene.tsx'

// This subtree has no Society, inspector, archive or other citizens' records.
export function Resident({
  self,
  topic,
  choose,
  submit,
  advanceQueued,
  leave,
  error,
}: {
  self: PrivateView
  topic: number
  choose: (i: number) => void
  submit: (m: PlayerMove) => void
  advanceQueued: () => void
  leave: () => void
  error: string
}) {
  const [editing, edit] = useState(false)
  const m = self.minds.find((m) => m.prompt.id === topic) ?? self.minds[0]
  topic = m?.prompt.id ?? -1
  const prompt = m?.prompt
  const memory = self.memory.filter((r) => r.topic === topic)
  const inbox = self.inbox.filter((r) => r.topic === topic)
  const names = (id: number) =>
    id === self.id
      ? self.name
      : id === -1
        ? '公共档案'
        : id === -2
          ? '核验机构'
          : (self.contacts.find((c) => c.id === id)?.name ?? '其他居民')
  const idle = self.tick >= self.duration
  function received(r: Reading) {
    return (
      <div className="sx-letter" key={r.id}>
        <div className="sx-line">
          <span className="sx-by">
            {r.from >= 0 ? <Avatar id={r.from} size={26} /> : <BookOpen size={18} />}
            {names(r.from)}
          </span>
          <span className={'sx-chip sx-' + r.kind}>{kinds[r.kind]}</span>
          <small>{stamp(r.tick)}</small>
        </div>
        <p className="sx-prose">{r.text}</p>
        <small>
          {r.signed ? (
            <>
              <CheckCheck size={15} /> 带签名的记录{r.asOf === undefined ? '' : ' · ' + stamp(r.asOf)}
            </>
          ) : r.source === null ? (
            '未注明来源'
          ) : (
            '标注来源为' + names(r.source)
          )}{' '}
          · {r.hop} 跳 · {stance(r.side)}
          {r.transfer && (r.transfer === 'private' ? ' · 仅本人看' : ' · 只能口述')}
        </small>
      </div>
    )
  }
  const visible = self.signals.filter((s) => s.topic === topic)
  return (
    <div className="sx-lab sx-resident">
      <header className="sx-header">
        <div className="sx-wrap">
          <div className="sx-brand">
            <img alt="" src={import.meta.env.BASE_URL + 'mark.svg'} />
            <strong>据说</strong>
            <b>居民模式</b>
          </div>
          <div className="sx-actions">
            <small>
              {stamp(self.tick)} / {stamp(self.duration)}
            </small>
            <Action icon={DoorOpen} onClick={leave}>
              结束扮演
            </Action>
          </div>
        </div>
      </header>
      <main className="sx-wrap">
        <div className="sx-private-heading">
          <div className="sx-bio">
            <Avatar id={self.id} size={56} />
            <span>
              <h1>我是{self.name}</h1>
              <small>
                {self.role} · {self.neighborhood} · {self.interest}
              </small>
            </span>
          </div>
          {self.minds.length > 1 && (
            <select aria-label="我的议题" value={topic} onChange={(e) => choose(+e.target.value)}>
              {self.minds.map((m) => (
                <option key={m.prompt.id} value={m.prompt.id}>
                  {m.prompt.claim}
                </option>
              ))}
            </select>
          )}
        </div>
        {error && <Message error>{error}</Message>}
        {!m ? (
          <section className="sx-card sx-pad sx-stack">
            <h2>
              <Inbox size={19} />
              我的收件箱
            </h2>
            <p className="sx-prose">
              还没有收到消息。{idle ? '本轮已经结束。' : '收到消息后，就可以查证、转述或决定自己的行动。'}
            </p>
            {self.organization && (
              <small>
                我在{self.organization.name}，代表是{self.organization.leader}。
              </small>
            )}
            <div className="sx-tags">
              {self.contacts.map((c) => (
                <span key={c.id}>
                  {c.name} · 信任 {pc(c.trust)}
                </span>
              ))}
            </div>
            <Action solid onClick={idle ? leave : advanceQueued}>
              {idle ? '返回观察者视角' : '等待一步'}
            </Action>
          </section>
        ) : (
          <div className="sx-private-grid">
            <div className="sx-stack">
              <section className="sx-card sx-pad sx-stack">
                <h2>
                  <UserRound size={19} />
                  我的判断
                </h2>
                <b>“{prompt.claim}”</b>
                <PrivateScales m={m} />
                <p className="sx-note">{m.reason}。以上判断截至上次行动，未读消息将在提交时处理。</p>
                <div className="sx-line">
                  <small>我观察到的选择</small>
                  <small>
                    {visible.filter((s) => s.act).length} / {visible.length} 人{prompt.yes}
                  </small>
                </div>
                {self.organization && (
                  <small>
                    我在{self.organization.name}，代表是{self.organization.leader}。
                    {!!self.organization.barred.length &&
                      '组织暂停邀请' + self.organization.barred.join('、') + '。'}
                  </small>
                )}
              </section>
              <section className="sx-card sx-pad sx-stack">
                <h2>
                  <UsersRound size={19} />
                  我的联系人
                </h2>
                {self.contacts.map((c) => (
                  <div key={c.id} className="sx-line">
                    <span className="sx-by">
                      <Avatar id={c.id} size={25} />
                      {c.name}
                    </span>
                    <small>
                      {c.excluded ? '排斥' : c.allied ? '结盟' : c.kind} · 信任 {pc(c.trust)}
                    </small>
                  </div>
                ))}
                {!self.contacts.length && <Empty social>暂无联系人</Empty>}
              </section>
            </div>
            <div className="sx-stack">
              <section className="sx-card sx-pad sx-stack">
                <h2>
                  <Inbox size={19} />
                  我的收件箱<small>待处理 {inbox.length} 条</small>
                </h2>
                <div className="sx-scroll">
                  {inbox.length ? inbox.map(received) : <Empty>暂时没有新的消息</Empty>}
                </div>
              </section>
              <section className="sx-card sx-pad sx-stack">
                <h2>
                  <NotebookText size={19} />
                  个人记忆<small>共用容量 {self.capacity} 条</small>
                </h2>
                {memory.length ? [...memory].reverse().map(received) : <Empty>暂时没有相关记忆</Empty>}
              </section>
            </div>
            <div className="sx-stack sx-private-compose">
              {idle ? (
                <section className="sx-card sx-pad sx-stack">
                  <h2>本轮已结束</h2>
                  <p>你最后一次选择了“{m.act ? prompt.yes : prompt.no}”。</p>
                  <Action onClick={leave} solid>
                    返回观察者视角
                  </Action>
                </section>
              ) : self.pending && !editing ? (
                <section className="sx-card sx-pad sx-stack">
                  <h2>已安排本步选择</h2>
                  <b>“{self.minds.find((v) => v.prompt.id === self.pending!.topic)?.prompt.claim}”</b>
                  <p className="sx-prose">{enact(self, self.pending).text}。</p>
                  <Action solid onClick={advanceQueued}>
                    执行原选择
                  </Action>
                  <Action onClick={() => edit(true)}>修改本步选择</Action>
                </section>
              ) : (
                <Compose key={self.tick + '-' + topic} self={self} topic={topic} submit={submit} />
              )}
              <section className="sx-card sx-pad sx-stack">
                <h2>
                  <History size={19} />
                  我的行动日志
                </h2>
                {self.diary.length ? (
                  [...self.diary].reverse().map((e) => (
                    <div key={e.tick} className="sx-letter">
                      <small>{stamp(e.tick)}</small>
                      <p className="sx-prose">{e.text}</p>
                    </div>
                  ))
                ) : (
                  <Empty>还没有主动行动</Empty>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

function Compose({
  self,
  topic,
  submit,
}: {
  self: PrivateView
  topic: number
  submit: (m: PlayerMove) => void
}) {
  const { prompt } = self.minds.find((m) => m.prompt.id === topic)!
  const contacts = self.contacts.filter((c) => !c.excluded)
  const received = [...self.memory, ...self.inbox]
    .filter((r) => r.topic === topic && r.side && r.hop < 9)
    .reverse()
  const [talk, setTalk] = useState<PlayerMove['talk']>('silent')
  const messages = received.filter((r) => r.transfer !== 'private')
  const target = talk !== 'silent' && talk !== 'check'
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = new FormData(e.currentTarget)
    const move: PlayerMove = { topic, talk }
    if (values.get('act') !== 'auto') move.act = values.get('act') === 'yes'
    if (target) move.to = Number(values.get('to'))
    if (values.get('message')) move.message = Number(values.get('message'))
    const transfer = values.get('transfer')
    if (talk === 'check' && (transfer === 'oral' || transfer === 'private')) move.transfer = transfer
    if (talk === 'assert') {
      move.text = String(values.get('text'))
      move.side = values.get('side') === '1' ? 1 : -1
    }
    submit(move)
  }
  return (
    <form className="sx-card sx-pad sx-stack sx-form" onSubmit={send}>
      <h2>
        <Footprints size={19} />
        这一步怎么做
      </h2>
      <label>
        选择行动
        <select name="act">
          <option value="auto">根据本人的判断决定</option>
          <option value="yes">{prompt.yes}</option>
          <option value="no">{prompt.no}</option>
        </select>
      </label>
      <label>
        交流方式
        <select value={talk} onChange={(e) => setTalk(e.target.value as PlayerMove['talk'])}>
          <option value="silent">保持沉默</option>
          <option value="check">私下查证</option>
          <option value="relay" disabled={!contacts.length || !messages.length}>
            原样转述
          </option>
          <option value="challenge" disabled={!contacts.length || !messages.length}>
            提出质疑
          </option>
          <option value="assert" disabled={!contacts.length}>
            自己发言
          </option>
        </select>
      </label>
      {target && (
        <label>
          发给谁
          <select name="to">
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · 信任 {pc(c.trust)}
              </option>
            ))}
          </select>
        </label>
      )}
      {(talk === 'relay' || talk === 'challenge' || talk === 'check') && (
        <label>
          引用的消息
          <select name="message">
            {talk === 'check' && <option value="">直接查阅该议题的记录</option>}
            {(talk === 'check' ? received : messages).map((r) => (
              <option key={r.id} value={r.id}>
                {stamp(r.tick)} · {r.text.slice(0, 40)}
              </option>
            ))}
          </select>
        </label>
      )}
      {talk === 'check' && (
        <label>
          回执转述方式
          <select name="transfer" aria-label="回执转述方式">
            <option value="">原样转发时保留签名</option>
            <option value="private">仅本人看，不能引用转发</option>
            <option value="oral">只能口述，转发不带签名</option>
          </select>
          <small>查证结果只发给你。此选项决定以后如何转述，不会立即把回执发给其他人。</small>
        </label>
      )}
      {talk === 'assert' && (
        <>
          <label>
            表达的立场
            <select name="side">
              <option value="1">支持这一说法</option>
              <option value="-1">反对这一说法</option>
            </select>
          </label>
          <label>
            消息内容
            <textarea name="text" required maxLength={160} placeholder="只会发给上面选中的联系人" />
          </label>
        </>
      )}
      <small>本步只发送你选择的消息。其他议题的行动由该居民自主决定。</small>
      <button className="sx-btn is-solid" type="submit">
        提交并推进一步 <ArrowRight size={16} />
      </button>
    </form>
  )
}
