import { inRange } from '../core/world.ts'
import { advance, createSociety } from './engine.ts'
import {
  arms,
  canAsk,
  compareAt,
  conditions,
  inquiryWorld,
  receiptAt,
  stateOf,
  type Arm,
  type Inquiry,
} from './inquiry.ts'
import { current } from './metrics.ts'
import { localProbe, masks, maskLabels } from './inquiry-probe.ts'
import { book, parseFile, replay, restore } from './snapshot.ts'
import { keysOf } from './scenarios.ts'
import { explanation, sign } from './parallel.ts'
import type { Society } from './types.ts'

export type InquiryView = {
  actor: number
  topic: number
  fork: number
  tick: number
  left: Arm
  right: Arm
  focus: number
}
export function branchAt(w: Society, fork: number) {
  inRange(fork, 0, w.config.duration - 1)
  return fork < w.tick ? replay(book(w), fork) : advance(w, fork)
}
export function defaultInquiry(w: Society, actor: number, topic: number, at = w.tick): InquiryView {
  const last = w.config.duration - 1
  const fork = Math.min(last, Math.max(w.issues[topic].opened + 1, at))
  return { actor, topic, fork, tick: w.config.duration, left: 'A', right: 'D', focus: actor }
}
// Apart from 1115 the gallery cases are post-hoc selections from the fixed replication.
// They set the focus and contrast only. All outcomes come from the engine.
export function exampleInquiry(seed = 1115) {
  const start = advance(
    createSociety({ scenario: 'morning', seed, audience: 'neighbors', rules: { checking: 0 } }),
    2,
  )
  const view = defaultInquiry(start, 9, 0)
  if (seed === 30296) view.focus = 14
  if (seed === 30746 || seed === 30050) {
    view.left = 'C'
    view.focus = seed === 30746 ? 16 : 8
  }
  return { start, view }
}
export function validateView(w: Society, v: InquiryView) {
  keysOf(v, ['actor', 'topic', 'fork', 'tick', 'left', 'right', 'focus'])
  inRange(v.actor, 0, w.people.length - 1)
  inRange(v.focus, 0, w.people.length - 1)
  inRange(v.topic, 0, w.issues.length - 1)
  inRange(v.fork, w.issues[v.topic].opened, w.config.duration - 1)
  inRange(v.tick, v.fork, w.config.duration)
  if (!arms.includes(v.left) || !arms.includes(v.right) || v.left === v.right)
    throw new Error('查证对照分支无效')
  return v
}
function validateTrial(start: Society, view: InquiryView) {
  validateView(start, view)
  if (start.tick !== view.fork || !canAsk(start, view.actor, view.topic))
    throw new Error('查证起点或居民不符合条件')
}
export function saveInquiry(start: Society, view: InquiryView) {
  validateTrial(start, view)
  return JSON.stringify({ format: 'jushuo-inquiry/1', base: book(start), view })
}
export function openInquiry(contents: string): { start: Society; view: InquiryView } {
  const raw = parseFile(contents)
  if (raw?.format !== 'jushuo-inquiry/1' || !raw.base || !raw.view) throw new Error('无法识别一人查证回放')
  keysOf(raw, ['format', 'base', 'view'])
  const start = restore(JSON.stringify(raw.base))
  validateTrial(start, raw.view)
  return { start, view: raw.view }
}

function selected(run: Inquiry, view: InquiryView) {
  const { tick, left, right } = view
  if (run.actor !== view.actor || run.topic !== view.topic || run.start.tick !== view.fork)
    throw new Error('查证条件不一致')
  const pair = compareAt(run, left, right, tick)
  const info = (a: Arm) => ({
    frame: current(inquiryWorld(run, a, tick), run.topic),
    trace: receiptAt(run, a, tick),
  })
  return { ...pair, left: info(left), right: info(right) }
}
export function historyTable(run: Inquiry, view: InquiryView) {
  const { history } = selected(run, view)
  const head =
    'seed,topic,actor,fork,tick,left,right,left_acting,right_acting,net,switched,ever,more,fewer,exposure,exposure_net'
  const rows = history.map((x) =>
    [
      run.start.config.seed,
      run.topic,
      run.actor,
      view.fork,
      x.tick,
      view.left,
      view.right,
      x.left,
      x.right,
      x.net,
      x.switched,
      x.ever,
      x.more,
      x.fewer,
      x.exposure,
      x.exposureNet,
    ].join(','),
  )
  return [head, ...rows, ''].join('\n')
}
export function peopleTable(run: Inquiry, view: InquiryView) {
  const { left, right, first } = selected(run, view)
  const labels = ['state', 'belief', 'expectation', 'arrival', 'held']
  const head = [
    'seed',
    'topic',
    'actor',
    'fork',
    'tick',
    'resident',
    'left',
    'right',
    ...['left', 'right'].flatMap((name) => labels.map((k) => name + '_' + k)),
    'first_action_gap',
  ]
  const rows = run.start.people.map(({ id }) => {
    const cells = [left, right].flatMap(({ frame, trace }) => {
      const p = frame.people[id]
      return [
        stateOf(p),
        p.known ? p.belief : '',
        p.known ? p.expectation : '',
        trace.first[id]?.tick ?? '',
        Number(trace.held.includes(id)),
      ]
    })
    return [
      run.start.config.seed,
      run.topic,
      run.actor,
      view.fork,
      view.tick,
      id,
      view.left,
      view.right,
      ...cells,
      first.find((p) => p.id === id)?.tick ?? '',
    ]
  })
  return [head, ...rows].map((row) => row.join(',')).join('\n') + '\n'
}
const escapeText = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/[\\|*_`<>[\]#&]/g, '\\$&')

function explainStep(run: Inquiry, view: InquiryView) {
  if (view.fork === view.tick) return []
  const { people, issues } = run.start
  const { focus, topic, tick } = view
  const issue = issues[topic]
  const options = { yes: escapeText(issue.yes), no: escapeText(issue.no), unread: '未读' }
  const pc = (x: number) => (x * 100).toFixed(1) + '%'
  const lines = [
    '## ' + people[focus].name + '的第 ' + tick + ' 步判断',
    '',
    '以下只重算当前一步。保留此前的信念、关系和记忆上限。遮住本次回执链时，只移去还在本步判断中使用的同源消息，不找回已遗忘的内容。暂停推测同伴时，仍可把发言当成个人证据，但不再用本步发言和观察到的行动更新群体预期，原有预期向 50% 回落。',
    '',
  ]
  for (const arm of [view.left, view.right]) {
    const result = localProbe(run, arm, focus, tick)
    lines.push('### ' + arm + ' · ' + conditions[arm].name, '')
    if (result.status !== 'ready') {
      lines.push(result.status === 'manual' ? '本步行动由玩家指定，不做重算。' : '本步尚未读到议题。', '')
      continue
    }
    const cues = result.cues.map(
      (c) =>
        people[c.from].name +
        (c.via === 'speech' ? '的发言 #' + (c.message + 1) : '的上一步行动') +
        '（' +
        pc(c.value) +
        '）',
    )
    lines.push(
      '上一步预期 ' +
        pc(result.prior) +
        '。本步使用 ' +
        result.retained.length +
        ' 条相关消息，其中 ' +
        result.focal.length +
        ' 条来自本次回执链。' +
        (cues.length
          ? '居民用以下线索推测同伴相信这一说法的程度。' + cues.join('、') + '。'
          : '没有用来推测同伴的新线索。'),
      '',
      '| 本步处理 | 个人相信 | 群体预期 | 得分 | 门槛 | 行动 |',
      '| --- | ---: | ---: | ---: | ---: | --- |',
    )
    for (const mask of masks) {
      const r = result.rows[mask]
      const values =
        r.state === 'unread'
          ? ['—', '—', '—', '—']
          : [pc(r.belief), pc(r.expectation), r.score.toFixed(4), r.threshold.toFixed(4)]
      lines.push('| ' + [maskLabels[mask], ...values, options[r.state]].join(' | ') + ' |')
    }
    lines.push('')
  }
  lines.push(
    '得分与门槛按模型记录显示，行动在四舍五入之前判定。单步变化不能推断此前的因果路径，也不代表重跑整个社会的结果。',
    '',
  )
  return lines
}
export function inquiryReport(run: Inquiry, view: InquiryView) {
  const { left, right, tick, fork, actor, topic } = view
  const { people, config, issues } = run.start
  const issue = issues[topic]
  const { flow, first, peak } = selected(run, view)
  const event = first[0]?.tick
  const label = escapeText(issue.yes)
  return [
    '# 一人查证 · ' + escapeText(issue.claim),
    '',
    '种子 ' +
      config.seed +
      '，' +
      people.length +
      ' 人。第 ' +
      fork +
      ' 步结束时由 ' +
      people[actor].name +
      '（编号 ' +
      actor +
      '）做一次交流选择，统计至第 ' +
      tick +
      ' 步。四个分支均不指定行动，仅替换该居民这一次自主发言与查档。此后全部自主演化。',
    '',
    '| 分支 | ' + label + ' | 已读 | 不信却行动 | 本次回执或同源说法到达 | 仍记得本次签名 |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...arms.map((id) => {
      const f = current(inquiryWorld(run, id, tick), topic)
      const proof = receiptAt(run, id, tick)
      const missing = proof.status === 'missing' ? '（查无记录）' : ''
      return (
        '| ' +
        [
          id + ' ' + conditions[id].name + missing,
          f.acting,
          f.know,
          f.doubtingAction,
          proof.reached.length,
          proof.held.length,
        ].join(' | ') +
        ' |'
      )
    }),
    '',
    '## ' + right + ' 减 ' + left,
    '',
    '选择“' +
      label +
      '”的人数净差为 ' +
      sign(flow.net) +
      ' 人。两边都已读且行动不同的有 ' +
      flow.switched.length +
      ' 人，其中转向这一行动的有 ' +
      flow.more +
      ' 人，转向“' +
      escapeText(issue.no) +
      '”的有 ' +
      flow.fewer +
      ' 人。',
    '',
    '另有 ' +
      flow.exposure.length +
      ' 人只在一边已读，贡献净差 ' +
      sign(flow.exposureNet) +
      ' 人。未读不作为反向选择。',
    '',
    event === undefined
      ? '尚未观察到两边都已读的居民做出不同行动。'
      : '首次行动分歧在第 ' +
        event +
        ' 步，涉及' +
        first
          .filter((x) => x.tick === event)
          .map((x) => people[x.id].name)
          .join('、') +
        '。',
    '',
    '到达人数按本次查证产生的消息根去重，包含本人及后续同源说法，不含独立查档。到达时间与行动变化的先后只能帮助追溯，不能证明某一条消息是唯一原因。',
    '',
    ...(peak
      ? [
          '截至第 ' +
            tick +
            ' 步，共有 ' +
            first.length +
            ' 人至少一次在两边做出不同行动。首次达到分歧峰值是在第 ' +
            peak.tick +
            ' 步，当时有 ' +
            peak.switched +
            ' 人选择不同。',
          '',
        ]
      : []),
    ...explainStep(run, view),
    '> ' + explanation,
    '',
  ].join('\n')
}
