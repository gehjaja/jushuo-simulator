import { equalJSON } from '../core/snapshot.ts'
import { round } from '../core/random.ts'
import { inRange } from '../core/world.ts'
import { advance, apply } from './engine.ts'
import { current, outcome } from './metrics.ts'
import { book, replay, parseFile } from './snapshot.ts'
import { scenarios, signalLabels } from './scenarios.ts'
import type { Frame, Policy, Society } from './types.ts'

export const plans = {
  institutions: '制度对照',
  behavior: '认知与传播',
  script: '剧本变量',
  signals: '群体预期依据',
}
export type Plan = keyof typeof plans
export const explanation = '结果只描述本模型、初始条件与规则下的模拟，不代表现实社会规律。'
export type Lane = {
  id: 'A' | 'B' | 'C' | 'D'
  title: string
  detail: string
  patch: Partial<Policy>
  changed: boolean
  world: Society
}
export type Comparison = { fork: number; plan: Plan; lanes: Lane[]; topic?: number }
type Condition = Pick<Lane, 'id' | 'title' | 'detail' | 'patch'> & { starters?: number[] }
export function strategies(w: Society, plan: Plan): readonly Condition[] {
  const capacity = Math.max(1, Math.min(2, w.rules.capacity - 1))
  const base = { id: 'A', title: '基准世界', detail: '沿用分支起点的所有条件', patch: {} } as const
  if (plan === 'signals')
    return [
      {
        ...base,
        detail: `群体预期依据为${signalLabels[w.rules.peerEvidence ?? 'both']}，四个世界的自主查证倾向均为 ${round(w.rules.checking * 100)}%`,
      },
      {
        id: 'B',
        title: signalLabels.speech,
        detail: '只根据其他人的发言估计他们的信念',
        patch: { peerEvidence: 'speech' },
      },
      {
        id: 'C',
        title: signalLabels.actions,
        detail: '只根据邻居上一步的行动估计他们的信念',
        patch: { peerEvidence: 'actions' },
      },
      {
        id: 'D',
        title: signalLabels.none,
        detail: '保留私人证据，群体预期逐步回到 50%',
        patch: { peerEvidence: 'none' },
      },
    ]
  if (plan === 'institutions')
    return [
      base,
      { id: 'B', title: '信息公开', detail: '原始记录向全体公开，每 3 步刷新', patch: { open: true } },
      {
        id: 'C',
        title: '核验机构',
        detail: '机构每 3 步向约 12% 的代表发放核验回执',
        patch: { institution: true },
      },
      { id: 'D', title: '短期记忆', detail: `每人只保留最近 ${capacity} 条消息`, patch: { capacity } },
    ] as const
  if (plan === 'behavior')
    return [
      base,
      {
        id: 'B',
        title: '消除压力',
        detail: '社会压力系数调至 0，保留私人判断与其他动机',
        patch: { pressure: 0 },
      },
      {
        id: 'C',
        title: '按人头采信',
        detail: '将不同转述人的说法当作独立证据',
        patch: { countVoices: true },
      },
      {
        id: 'D',
        title: '停止转述',
        detail: '自动转述倾向调至 0，仍可接收公告和玩家消息',
        patch: { sharing: 0 },
      },
    ] as const
  if (plan === 'script') {
    const scenario = w.config.scenario
    const variable = (['B', 'C', 'D'] as const).map((id, i): Condition => {
      if (scenario === 'party') {
        const n = w.people.length
        const goal = [1, Math.max(2, Math.round(n * 0.1)), Math.max(3, Math.ceil(n * 0.3))][i]
        const starters = w.people
          .filter((p) => !p.minds[0].act && !w.pending[p.id])
          .slice(0, goal)
          .map((p) => p.id)
        return {
          id,
          title: `${goal} 人先报名`,
          detail: `下一步让 ${starters.length} 位未报名者先报名，保留自主交流`,
          patch: {},
          starters,
        }
      }
      if (scenario === 'utopia') {
        const resources = [0.5, 1, 3][i]
        return {
          id,
          title: `人均 ${resources} 份`,
          detail: '改变可领取物资数量，每人基本需求为一份',
          patch: { resources },
        }
      }
      if (scenario === 'babel') {
        const mutation = [0, 0.15, 0.75][i]
        return {
          id,
          title: `改写 ${mutation * 100}%`,
          detail: '改变转述时的改写倾向，其他语义规则保持不变',
          patch: { mutation },
        }
      }
      if (scenario === 'ballot') {
        const pressure = [0, 0.5, 1][i]
        return {
          id,
          title: `压力 ${pressure * 100}%`,
          detail: '改变群体预期对一票重要性的影响',
          patch: { pressure },
        }
      }
      const checking = [0, 0.02, 0.2][i]
      return {
        id,
        title: `查证 ${checking * 100}%`,
        detail: '只调整主动查档的倾向，继续接收邻居发言与公告',
        patch: { checking },
      }
    })
    return [base, ...variable]
  }
  throw new Error('未知对照方案')
}
export function launch(w: Society, fork = w.tick, plan: Plan = 'institutions'): Comparison {
  inRange(fork, 0, Math.min(w.tick, w.config.duration - 1))
  const original = fork === w.tick ? w : replay(book(w), fork)
  const lanes = strategies(original, plan).map(({ id, title, detail, patch, starters = [] }) => {
    const changeRules = Object.entries(patch).some(([k, v]) => original.rules[k as keyof Policy] !== v)
    const changed = changeRules || starters.length > 0
    let world = structuredClone(original)
    if (changeRules) world = apply(world, { role: 'god' }, { type: 'rules', patch })
    for (const actor of starters)
      world = apply(
        world,
        { role: 'resident', id: actor },
        { type: 'move', actor, move: { topic: 0, talk: 'auto', act: true } },
      )
    return { id, title, detail, patch, changed, world }
  })
  return { fork, plan, lanes }
}
export function progress(batch: Comparison, to = batch.lanes[0].world.config.duration): Comparison {
  return { ...batch, lanes: batch.lanes.map((l) => ({ ...l, world: advance(l.world, to) })) }
}
export function saveComparison({ fork, plan, lanes, topic }: Comparison) {
  const { world } = lanes[0]
  return JSON.stringify({
    format: 'jushuo-comparison/2',
    ...(topic === undefined ? {} : { topic: inRange(topic, 0, world.issues.length - 1) }),
    fork,
    plan,
    tick: world.tick,
    base: { ...book(world), tick: fork },
  })
}
export function resumeComparison(json: string) {
  const parsed = parseFile(json)
  if (parsed?.format !== 'jushuo-comparison/2' || parsed.fork !== parsed.base?.tick)
    throw new Error('无法识别对照记录')
  const batch = progress(launch(replay(parsed.base), parsed.fork, parsed.plan), parsed.tick)
  if (parsed.topic !== undefined)
    batch.topic = inRange(parsed.topic, 0, batch.lanes[0].world.issues.length - 1)
  if (!equalJSON(parsed, JSON.parse(saveComparison(batch)))) throw new Error('对照记录不完整')
  return batch
}

const deltaKeys = [
  'acting',
  'affirm',
  'doubtingAction',
  'falseAction',
  'know',
  'belief',
  'expectation',
  'wrongMajority',
  'meanTrust',
  'alliances',
  'excluded',
  'groupExclusions',
  'conflicts',
  'groups',
  'forgotten',
  'receipts',
  'origins',
  'controversy',
  'meaningGap',
] as const
type Delta = Record<(typeof deltaKeys)[number], number>
function differences(f: Frame, base: Frame) {
  return Object.fromEntries(deltaKeys.map((k) => [k, round(f[k] - base[k])])) as Delta
}

function compareHistory(frames: Frame[], base: Frame[], w: Society) {
  const residents = w.people.map((p) => ({ id: p.id, name: p.name, steps: 0, beliefGap: 0, first: 0 }))
  let first: { tick: number; actions: string[]; beliefs: string[] } | null = null
  let firstAction: { tick: number; actions: string[] } | null = null
  for (const [j, f] of frames.entries()) {
    const actions: string[] = [],
      beliefs: string[] = []
    f.people.forEach((p, id) => {
      const prior = base[j].people[id]
      const person = residents[id]
      if (p.act !== prior.act) {
        person.steps++
        actions.push(person.name)
      }
      if (p.belief !== prior.belief || p.expectation !== prior.expectation) {
        person.beliefGap = Math.max(person.beliefGap, Math.abs(p.belief - prior.belief))
        beliefs.push(person.name)
      }
      if (
        !person.first &&
        (p.act !== prior.act || p.belief !== prior.belief || p.expectation !== prior.expectation)
      )
        person.first = f.tick
    })
    if (!first && (actions.length || beliefs.length)) first = { tick: f.tick, actions, beliefs }
    if (!firstAction && actions.length) firstAction = { tick: f.tick, actions }
  }
  const keyPeople = residents
    .filter((p) => p.first)
    .sort((a, b) => b.steps - a.steps || b.beliefGap - a.beliefGap || a.id - b.id)
    .slice(0, 5)
    .map((p) => ({ ...p, beliefGap: round(p.beliefGap) }))
  return { first, firstAction, keyPeople, divergentSteps: residents.reduce((s, p) => s + p.steps, 0) }
}

export function report(batch: Comparison, topic = 0) {
  const { world: original } = batch.lanes[0]
  const { config } = original
  const issue = original.issues[inRange(topic, 0, original.issues.length - 1)]
  const base = current(original, topic)
  const frames = (w: Society) => w.timeline.filter((f) => f.topic === topic && f.tick >= batch.fork)
  const control = frames(original)
  const rows = batch.lanes.map(({ id, title, detail, patch, changed, world }) => {
    const frame = current(world, topic)
    const series = frames(world)
    const later = series.slice(1)
    const atRisk = later.length ? later : series
    const peak = atRisk.reduce((best, f) => (f.doubtingAction > best.doubtingAction ? f : best))
    const peakCount = later.filter((f) => f.doubtingAction === config.population).length
    const delta = differences(frame, base)
    const turns = later
      .map((f, i) => ({ tick: f.tick, shift: f.acting - series[i].acting }))
      .filter((x) => x.shift !== 0)
      .sort((a, b) => Math.abs(b.shift) - Math.abs(a.shift) || a.tick - b.tick)
    return {
      id,
      title,
      detail,
      patch,
      changed,
      frame,
      delta,
      peak,
      peakCount,
      turn: turns[0] ?? null,
      outcome: outcome(world, topic),
      ...compareHistory(later, control.slice(1), world),
    }
  })
  return {
    plan: batch.plan,
    fork: batch.fork,
    tick: original.tick,
    config,
    scenario: scenarios[config.scenario].title,
    topic,
    claim: issue.claim,
    yes: issue.yes,
    no: issue.no,
    rows,
    explanation,
  }
}
export type Report = ReturnType<typeof report>
export const sign = (v: number) => (v > 0 ? '+' : '') + v
const pct = (n: number) => round(n * 100) + '%'
const safe = (text: string) => text.replaceAll(/[\r\n]+/g, ' ').replaceAll(/[\\|*`_<>[\]#&]/g, '\\$&')
export function markdown(r: Report) {
  const lines = [
    `# 《据说》社会实验室 · ${r.scenario} · ${plans[r.plan]}`,
    '',
    `命题为“${safe(r.claim)}”。行动统计选择“${safe(r.yes)}”的人数。`,
    `种子 ${r.config.seed}，${r.config.population} 人，第 ${r.fork} 步分支，统计到第 ${r.tick} 步。`,
    ...(r.config.audience === 'neighbors'
      ? ['首个议题仅向发言人及其联系人投递。其他人必须先收到消息，才会决定行动。']
      : []),
    '',
    '| 世界 | 相信 | 行动 | Δ 行动 | 不信却行动 | 误判多数 | 平均信任 | 敌对 | 个人排斥 | 集体排斥 | 组织 | 遗忘 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ]
  for (const row of r.rows) {
    const f = row.frame
    lines.push(
      `| ${row.id} ${row.title} | ${f.affirm} | ${f.acting} | ${sign(row.delta.acting)} | ${f.doubtingAction} | ${f.wrongMajority} | ${pct(f.meanTrust)} | ${f.conflicts} | ${f.excluded} | ${f.groupExclusions} | ${f.groups} | ${f.forgotten} |`,
    )
  }
  lines.push(
    '',
    '行动差值以 A 为基准。个人相信程度高于 50% 算相信，低于 50% 且听过消息又选择对应行动算不信却行动。个人关系按有向边计，集体排斥按组织与被限制居民的配对计，遗忘按已处理但不在记忆中的消息份数计。',
  )
  for (const row of r.rows) {
    const { id, title, changed, detail, first, firstAction, keyPeople, peak, peakCount, turn } = row
    lines.push(
      '',
      `## ${id} · ${title}`,
      '',
      detail + (id !== 'A' && !changed ? '（起点已满足，未额外干预）' : '') + '。',
      safe(row.outcome) + '。',
    )
    if (r.tick > r.fork)
      lines.push(
        `分支后第 ${peak.tick} 步首次达到不信却行动峰值 ${peak.doubtingAction} 人，共有 ${peakCount} 步全员如此。`,
      )
    if (turn) lines.push(`行动人数变化最大的是第 ${turn.tick} 步，变化 ${sign(turn.shift)} 人。`)
    if (id === 'A') continue
    lines.push(
      first
        ? `与 A 的个人判断、预期或行动最早在第 ${first.tick} 步不同。`
        : '与 A 没有观察到判断、预期或行动差异。',
    )
    if (firstAction)
      lines.push(`最早的行动差异发生在第 ${firstAction.tick} 步，涉及 ${firstAction.actions.join('、')}。`)
    if (keyPeople.length)
      lines.push(
        '与 A 选择不同的步数及最大信念差距（最多列五人）',
        '',
        ...keyPeople.map((p) => `- ${p.name}，${p.steps} 步，${round(p.beliefGap * 100)} 个百分点`),
      )
  }
  return lines.concat('', '> ' + r.explanation, '').join('\n')
}
export function table(r: Report) {
  const headers = [
    'seed',
    'scenario',
    'topic',
    'fork',
    'tick',
    'branch',
    'changed',
    ...deltaKeys,
    ...deltaKeys.map((k) => 'delta_' + k),
    'first_change',
    'first_action',
    'peak_doubting',
    'all_doubting_steps',
    'different_person_steps',
  ]
  return (
    [
      headers,
      ...r.rows.map((row) => [
        r.config.seed,
        r.config.scenario,
        r.topic,
        r.fork,
        r.tick,
        row.id,
        row.changed,
        ...deltaKeys.map((k) => row.frame[k]),
        ...deltaKeys.map((k) => row.delta[k]),
        row.first?.tick ?? '',
        row.firstAction?.tick ?? '',
        r.tick > r.fork ? row.peak.doubtingAction : '',
        row.peakCount,
        row.divergentSteps,
      ]),
    ]
      .map((values) => values.join(','))
      .join('\n') + '\n'
  )
}
