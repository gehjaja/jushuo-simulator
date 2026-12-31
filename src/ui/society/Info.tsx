import { useState } from 'react'
import {
  Archive,
  ArrowRight,
  Database,
  Download,
  FileUp,
  GitCompareArrows,
  History,
  Info,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react'
import { saveFile } from '../common.tsx'
import { scenarios, signalLabels } from '../../society/scenarios.ts'
import { serialize } from '../../society/snapshot.ts'
import { current, outcome } from '../../society/metrics.ts'
import { explanation } from '../../society/parallel.ts'
import type { Society } from '../../society/types.ts'
import { Action, Message, pc, stamp } from './controls.tsx'
import type { Saved } from './session.ts'

export function Library({
  w,
  items,
  upload,
  load,
  save,
  paused,
  blocked,
  review,
}: {
  w: Society
  items: Saved[]
  upload: (input: string) => void
  load: (s: Saved) => void
  save: () => void
  paused: boolean
  blocked: boolean
  review?: { label: string; file: string; read: () => string }
}) {
  const [error, warn] = useState('')
  const [stored, storedAs] = useState(false)
  async function read(file?: File) {
    if (!file) return
    try {
      if (file.size > 128 * 1024 * 1024) throw new Error('文件过大，可改用精简记录')
      upload(await file.text())
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <div className="sx-stack sx-pad">
      <h3>
        <Database size={17} />
        当前世界
      </h3>
      <div className="sx-line">
        <b>{scenarios[w.config.scenario].title}</b>
        <small>
          种子 {w.config.seed} · {stamp(w.tick)}
        </small>
      </div>
      {blocked ? (
        <Message>浏览器未开放本机存储。可将进度导出为文件，稍后在此导入。</Message>
      ) : paused ? (
        <Message error>自动保存已暂停。另存到本机时会先备份原记录，再恢复自动保存。</Message>
      ) : (
        <small>最多保留 10 份历史记录，切换实验或从过去改写时也会自动留存。</small>
      )}
      {review && (
        <>
          <Action solid icon={Download} onClick={() => saveFile(review.read(), review.file)}>
            {review.label}
          </Action>
          <small>回放保留分支和当前查看位置。下方的世界快照只保存原世界。</small>
        </>
      )}
      <div className="sx-grid2">
        <Action
          disabled={blocked}
          onClick={() => {
            try {
              save()
              storedAs(true)
              warn('')
            } catch (e) {
              storedAs(false)
              warn((e as Error).message)
            }
          }}
          icon={Archive}
        >
          {stored ? '已保存在本机' : '另存到本机'}
        </Action>
        <Action
          solid={!review}
          icon={Download}
          onClick={() => saveFile(serialize(w), 'society.snapshot.json')}
        >
          导出世界快照
        </Action>
      </div>
      <Action icon={Download} onClick={() => saveFile(serialize(w, true), 'society.replay.json')}>
        导出精简回放
      </Action>
      <label className="sx-upload">
        <FileUp size={18} />
        导入快照、回放或复核方案
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            void read(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      <Message>
        文件包含原始设定和操作历史，仅限实验者使用。快照和回放会在导入时重建。复核方案需点击重算后才能查看结果。
      </Message>
      {error && <Message error>{error}</Message>}
      {!!items.length && (
        <>
          <h3>
            <History size={18} />
            最近存档
          </h3>
          <div>
            {items.map((s, i) => {
              const title = scenarios[s.data.config.scenario]?.title ?? '存档'
              const marker = s.inquiry ? '查证' : s.comparison ? '对照' : ''
              const at = s.inquiry && Number.isInteger(s.inquiry.tick) ? s.inquiry.tick : s.tick
              const description =
                s.data.config.population + ' 人 · 种子 ' + s.data.config.seed + ' · ' + stamp(at)
              return (
                <button
                  key={i}
                  className="sx-save-row"
                  aria-label={'载入' + marker + ' ' + title + ' ' + description}
                  onClick={() => {
                    try {
                      load(s)
                    } catch (e) {
                      warn((e as Error).message)
                    }
                  }}
                >
                  <span>
                    <b>
                      {marker && marker + ' '}
                      {title}
                    </b>
                    <small>{description}</small>
                  </span>
                  <ArrowRight size={17} />
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
export function Metrics({ w, topic }: { w: Society; topic: number }) {
  const f = current(w, topic)
  const issue = w.issues[topic]
  const peak = w.timeline
    .filter((frame) => frame.topic === topic)
    .reduce((p, q) => (p.doubtingAction >= q.doubtingAction ? p : q))
  const rows = [
    ['知晓', f.know, '已经处理过这个议题的消息，包含后来遗忘的人。'],
    ['私下相信', f.affirm, '个人相信程度高于 50% 的居民，恰好 50% 算未决。'],
    ['采取行动', f.acting, '选择“' + issue.yes + '”的人数，对应另一种选择为“' + issue.no + '”。'],
    ['不信却行动', f.doubtingAction, '听过消息，相信程度低于 50%，仍然选择“' + issue.yes + '”。'],
    [
      '误判多数',
      f.wrongMajority,
      '对其他人是否过半相信的估计与实际相反。每人都排除自己，预期正好 50% 时不计。',
    ],
    ['平均相信程度', pc(f.belief, 1), '居民对当前说法的平均相信程度。'],
    ['平均群体预期', pc(f.expectation, 1), '居民根据收到的发言和观察到的选择估计其他人相信的程度。'],
    ['遗忘份数', f.forgotten, '已处理但已离开个人记忆的消息总份数。所有议题共享记忆容量。'],
    ['平均信任', pc(f.meanTrust, 1), '所有有向联系的平均信任值，无关系时记为零。'],
    ['组织', f.groups, '至少三人通过相互提名组成的群体数。'],
    ['个人排斥', f.excluded, '一名居民拒绝与另一人直接通信算一条，双方互相拒绝算两条。'],
    [
      '集体排斥',
      f.groupExclusions,
      '组织过半成员拒绝联系同一名外部居民后，组织暂停邀请他。每个组织和每名被限制者组成一对。',
    ],
  ]
  return (
    <div className="sx-stack sx-pad">
      <h3>{outcome(w, topic)}</h3>
      <Message>
        截至 {stamp(f.tick)}，不信却行动的峰值为 {peak.doubtingAction} 人，最早出现在 {stamp(peak.tick)}。
      </Message>
      {rows.map(([name, n, detail]) => (
        <div key={name}>
          <div className="sx-line">
            <b>{name}</b>
            <b>{n}</b>
          </div>
          <small>{detail}</small>
        </div>
      ))}
      <small>{explanation}</small>
    </div>
  )
}
export function Guide({ w }: { w: Society }) {
  const r = w.rules
  return (
    <div className="sx-stack sx-pad">
      <h3>
        <Info size={17} />
        怎样读这场实验
      </h3>
      <p className="sx-prose">
        {scenarios[w.config.scenario].description}{' '}
        居民知道自己面对的问题，证据则来自本人收件箱和记忆。每一步先同时决策，再统一投递新消息。已送达的信要到下一步才影响判断。
      </p>
      <p className="sx-prose">
        行动图上的橙色问号表示心里存疑却仍采取对应行动。点一名居民，切到「传播」看本轮收发，切到「信任」看这个人对联系人的看法。
      </p>
      <h3>
        <ArrowRight size={17} />
        谁影响了谁
      </h3>
      <p className="sx-prose">
        在关系图点「谁影响了谁」，或在消息溯源点「查看这条的影响」。沿着姓名逐段查看原话、改写和收件人的反应。点「在关系图上看」可只标出通往该收件人的路径。
      </p>
      <p className="sx-prose">
        「少这条」只重算读信那一轮，保留记忆中的其他消息和同伴的行动。即使读完改了主意，少了这一条也可能作出相同选择，比如同一份原件有多人转发。
      </p>
      <h3>
        <ShieldCheck size={17} />
        消息和身份
      </h3>
      <p className="sx-prose">
        普通口头证据按来源去重，按接收者的信任与怀疑程度加权。观察者能看客观记录。切换到神明可以干预，扮演居民时只能获得个人视野。结束扮演才会恢复全局工具。
      </p>
      <h3>
        <GitCompareArrows size={17} />
        平行世界
      </h3>
      <p className="sx-prose">
        选择过去任意一步作为起点，保留该步已经发生的干预。四个世界使用同一个种子，切换到其他分支会自动保留原进度。对照回放可在实验存档导入。
      </p>
      <h3>
        <ScanSearch size={17} />
        一人查证
      </h3>
      <p className="sx-prose">
        让同一居民沉默一步、只看回执、口头转告或带签转发。先看行动流向，再点击头像和「拆解这一步」核对个人信念与群体预期。查证发出后要经过两步，回执才可能影响判断。点击分歧峰值可以回到最多人选择不同的时刻。
      </p>
      <div className="sx-tags">
        {[
          '压力 ' + pc(r.pressure),
          '转述 ' + pc(r.sharing),
          '改写 ' + pc(r.mutation),
          '自主查证 ' + pc(r.checking, 1),
          '记忆 ' + r.capacity + ' 条',
          '人均物资 ' + r.resources + ' 份',
          '群体预期依据 · ' + signalLabels[r.peerEvidence ?? 'both'],
          r.countVoices ? '按转述人采信' : '按信源去重',
          r.open ? '公开信息' : '常规披露',
          r.institution ? '设有核验机构' : '无核验机构',
        ].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <Message>{explanation}</Message>
    </div>
  )
}
