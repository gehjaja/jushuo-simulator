import { useState } from 'react'
import { ArrowUpRight, Footprints, MessageSquareText } from 'lucide-react'
import { conditions, inquiryWorld, type Arm, type Inquiry } from '../../society/inquiry.ts'
import { localProbe, masks, maskLabels } from '../../society/inquiry-probe.ts'
import type { InquiryView } from '../../society/inquiry-record.ts'
import { Modal } from '../common.tsx'
import { Avatar } from '../Avatar.tsx'
import { Message, pc, stamp } from './controls.tsx'

export function InquiryProbe({
  run,
  view,
  close,
  inspect,
}: {
  run: Inquiry
  view: InquiryView
  close: () => void
  inspect: (arm: Arm, letter: number) => void
}) {
  const { left, right, tick, focus, topic } = view
  const [arm, select] = useState<Arm>(right)
  const world = inquiryWorld(run, arm, tick)
  const { claim, yes, no } = world.issues[topic]
  const label = { yes, no, unread: '未读' }
  const person = world.people[focus]
  const probe = localProbe(run, arm, focus, tick)
  return (
    <Modal title="拆解这一步" wide close={close}>
      <div className="sx-stack sx-pad iq-probe">
        <div className="sx-line sx-wrap-row">
          <div className="sx-by">
            <Avatar size={34} id={focus} />
            <b>
              {person.name} · {stamp(tick)}
            </b>
          </div>
          <div className="sx-segment">
            {[left, right].map((id) => (
              <button key={id} type="button" aria-pressed={arm === id} onClick={() => select(id)}>
                {id} · {conditions[id].name}
              </button>
            ))}
          </div>
        </div>
        {probe.status !== 'ready' ? (
          <Message>
            {probe.status === 'manual'
              ? '本步行动由玩家指定，不能解释为居民自己的选择。'
              : probe.status === 'fork'
                ? '还没做出分支后的第一个决定。'
                : '本步还没有读到所选议题。未读不按反向选择计算。'}
          </Message>
        ) : (
          <>
            <div>
              <h3>如何判断「{claim}」？</h3>
              <p className="sx-prose">
                这一步用到 {probe.retained.length} 条相关消息，其中 {probe.focal.length}{' '}
                条属于本次回执链。上一步的群体预期为 {pc(probe.prior, 1)}。
              </p>
            </div>
            <div className="iq-checks">
              <div className="iq-check-head">
                {['本步处理', '个人相信', '群体预期', '得分 / 门槛', '行动'].map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
              {masks.map((key) => {
                const state = probe.rows[key],
                  known = state.state !== 'unread'
                return (
                  <div
                    key={key}
                    className={
                      key === 'actual'
                        ? 'is-actual'
                        : state.state === probe.rows.actual.state
                          ? ''
                          : 'is-changed'
                    }
                  >
                    <b>{maskLabels[key]}</b>
                    <span>
                      <small>个人相信</small>
                      {known ? pc(state.belief, 1) : '—'}
                    </span>
                    <span>
                      <small>群体预期</small>
                      {known ? pc(state.expectation, 1) : '—'}
                    </span>
                    <span>
                      <small>得分 / 门槛</small>
                      {known ? state.score.toFixed(4) + ' / ' + state.threshold.toFixed(4) : '—'}
                    </span>
                    <strong>{label[state.state]}</strong>
                  </div>
                )
              })}
            </div>
            <small>得分达到门槛就选择「{yes}」。数值按模型记录显示，行动在四舍五入之前决定。</small>
            <div>
              <h3>用来推测同伴的线索 · {probe.cues.length} 人</h3>
              <p className="sx-prose">
                同一人只计一次。数字是{person.name}根据线索估计对方相信这条说法的程度，不代表对方的真实想法。
              </p>
            </div>
            {probe.cues.length > 0 ? (
              <div className="iq-cues">
                {probe.cues.map((c) => {
                  const name = world.people[c.from].name
                  const m = c.via === 'speech' ? world.messages[c.message] : null
                  const Icon = m ? MessageSquareText : Footprints
                  return (
                    <div key={c.from} className="iq-cue">
                      <div className="sx-line sx-wrap-row">
                        <span className="sx-by">
                          <Icon size={15} />
                          <b>{name}</b>
                          {m ? '发言 #' + (m.id + 1) : '上一步的行动'}
                          <b>{pc(c.value)}</b>
                        </span>
                        {m && m.kind !== 'lost' && (
                          <button type="button" className="sx-link" onClick={() => inspect(arm, m.id)}>
                            查看{name}的发言路径 <ArrowUpRight size={14} />
                          </button>
                        )}
                      </div>
                      <p className="sx-prose">{m ? m.text : c.value > 0.5 ? yes : no}</p>
                    </div>
                  )
                })}
              </div>
            ) : (
              <small>没有可用的新线索，沿用模型对既有预期的处理。</small>
            )}
            <div className="sx-note iq-explain">
              <p>
                <b>遮住回执链</b>　移去本步使用的这张回执及其后续转述，已遗忘的内容不补回。
              </p>
              <p>
                <b>暂停推测同伴</b>　仍可把发言当作个人证据。本步不用发言和行动更新群体预期，原有预期向 50%
                回落。报名与词义等剧本中的直接观察仍然生效。
              </p>
              <p>这里只重算当前一步，保留过去的记忆和关系，不影响任一世界。</p>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
