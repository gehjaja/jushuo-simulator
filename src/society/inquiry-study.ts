import { inRange } from '../core/world.ts'
import { advance, apply } from './engine.ts'
import { arms, canAsk, compareAt, inquiryWorld, receiptAt, runInquiry, type Arm } from './inquiry.ts'
import { current } from './metrics.ts'
import { replay } from './snapshot.ts'
import type { Book, Policy, Society } from './types.ts'

export const pairs = arms.flatMap((a, i) => arms.slice(i + 1).map((b) => [a, b] as const))

// A referenced message number may denote a completely different sender or
// topic after reseeding. Do not carry a player's choices between networks.
export function seedStart(base: Book, seed: number) {
  if (base.commands.some(({ op }) => op.type === 'move'))
    throw new Error('起点包含居民操作，换种子可能改变其视野。请回到这次操作之前。')
  return replay({ ...base, config: { ...base.config, seed } })
}

export const followups = {
  keep: { name: '沿用原有规则', patch: null },
  resume: { name: '自主查证倾向设为 5.5%', patch: { checking: 0.055 } },
  unchecked: { name: '停止自主查证', patch: { checking: 0 } },
  pressure: { name: '社会压力设为 45%', patch: { pressure: 0.45 } },
  peers: { name: '停止更新群体预期', patch: { peerEvidence: 'none' } },
  quiet: { name: '停止自主分享', patch: { sharing: 0 } },
} as const satisfies Record<string, { name: string; patch: Partial<Policy> | null }>
export type BatchPlan = {
  base: Book
  actor: number
  topic: number
  first: number
  total: number
  setting: keyof typeof followups
}
export function batchStart(plan: BatchPlan, seed: number) {
  const { first, total, setting } = plan
  inRange(total, 1, 1000)
  inRange(first, 0, 4294967296 - total)
  inRange(seed, first, first + total - 1)
  if (!Object.hasOwn(followups, setting)) throw new Error('无法识别查证后规则')
  const w = seedStart(plan.base, seed)
  const { patch } = followups[setting]
  return patch ? apply(w, { role: 'god' }, { type: 'rules', patch }) : w
}
export function batchPoint(plan: BatchPlan, index: number) {
  return measure(batchStart(plan, plan.first + index), plan.actor, plan.topic)
}

export const filters = {
  eligible: '全部已读组',
  lower: '人数减少',
  same: '人数持平',
  higher: '人数增加',
  transient: '曾经分歧，末步持平',
  offset: '两种方向同时出现',
  exposure: '仅一边已读',
}
export type Filter = keyof typeof filters
export function reviewRows(rows: Measurement[], left: Arm, right: Arm, mode: Filter) {
  return rows.filter((r) => {
    if (!r.eligible) return false
    const gap = difference(r, left, right)
    switch (mode) {
      case 'eligible':
        return true
      case 'lower':
        return gap.delta < 0
      case 'same':
        return gap.delta === 0
      case 'higher':
        return gap.delta > 0
      case 'transient':
        return gap.first !== null && gap.delta === 0
      case 'offset':
        return gap.more > 0 && gap.fewer > 0
      case 'exposure':
        return gap.exposure > 0
    }
  })
}

type Counts = { acting: number; known: number; doubt: number; reached: number; held: number; missing: number }
type Gap = { more: number; fewer: number; exposure: number; exposureNet: number; first: number | null }
export type Measurement = {
  seed: number
  fork: number
  tick: number
  actor: number
  topic: number
  eligible: boolean
  arms: Record<Arm, Counts>
  gaps: Record<string, Gap>
}

export function measure(start: Society, actor: number, topic: number): Measurement {
  inRange(actor, 0, start.people.length - 1)
  inRange(topic, 0, start.issues.length - 1)
  const tick = start.config.duration
  const eligible = canAsk(start, actor, topic)
  // An unread subject is not replaced by a more convenient participant.
  // Ineligible worlds keep their actual autonomous endpoint for all arms.
  if (!eligible && start.people[actor].minds[topic].heard > 0) throw new Error('本步无法为该居民安排查证')
  const run = eligible ? runInquiry(start, actor, topic) : null
  const baseline = run ? null : advance(start)
  const counts = {} as Record<Arm, Counts>
  const gaps: Record<string, Gap> = {}
  for (const id of arms) {
    const f = current(run ? inquiryWorld(run, id, tick) : baseline!, topic)
    const proof = run ? receiptAt(run, id, tick) : null
    counts[id] = {
      acting: f.acting,
      known: f.know,
      doubt: f.doubtingAction,
      reached: proof?.reached.length ?? 0,
      held: proof?.held.length ?? 0,
      missing: Number(proof?.status === 'missing'),
    }
  }
  for (const [a, b] of pairs) {
    const result = run ? compareAt(run, a, b, tick) : null
    const { more = 0, fewer = 0, exposureNet = 0, exposure = [] } = result?.flow ?? {}
    if (more - fewer + exposureNet !== counts[b].acting - counts[a].acting)
      throw new Error('配对分解与行动人数不符')
    gaps[a + b] = {
      more,
      fewer,
      exposureNet,
      exposure: exposure.length,
      first: result?.first[0]?.tick ?? null,
    }
  }
  return { seed: start.config.seed, actor, topic, fork: start.tick, tick, eligible, arms: counts, gaps }
}

export function difference(row: Measurement, left: Arm, right: Arm) {
  if (left === right) throw new Error('不能与同一分支对比')
  const g = row.gaps[left + right]
  const reversed = row.gaps[right + left]
  const gap = g ?? {
    ...reversed,
    more: reversed.fewer,
    fewer: reversed.more,
    exposureNet: 0 - reversed.exposureNet,
  }
  return { ...gap, delta: row.arms[right].acting - row.arms[left].acting }
}

export function paired(changes: number[], total: number) {
  inRange(total, Math.max(1, changes.length), Number.MAX_SAFE_INTEGER)
  const count = changes.length
  const sum = changes.reduce((a, b) => a + b, 0)
  const mean = count ? sum / count : null
  const sd = count < 2 ? null : Math.sqrt(changes.reduce((s, x) => s + (x - mean!) ** 2, 0) / (count - 1))
  const half = sd === null ? null : (1.96 * sd) / Math.sqrt(count)
  const interval = half === null ? null : ([mean! - half, mean! + half] as const)
  return {
    count,
    total,
    mean,
    sd,
    interval,
    allMean: sum / total,
    lower: changes.filter((x) => x < 0).length,
    same: changes.filter((x) => x === 0).length,
    higher: changes.filter((x) => x > 0).length,
  }
}
export function summarizeInquiry(rows: Measurement[], left: Arm, right: Arm) {
  if (left === right) throw new Error('请选择两个不同的分支')
  if (new Set(rows.map((r) => r.seed)).size !== rows.length) throw new Error('存在重复种子')
  if (rows.some((r) => (['actor', 'topic', 'fork', 'tick'] as const).some((k) => r[k] !== rows[0][k])))
    throw new Error('查证人、议题或时间不同，不能合并统计')
  return paired(
    rows.filter((r) => r.eligible).map((r) => difference(r, left, right).delta),
    rows.length,
  )
}

// Fixed ASCII headers and numerical values keep imported text out of spreadsheet formulas.
export function inquiryTable(rows: Measurement[]) {
  const counts = ['acting', 'known', 'doubt', 'reached', 'held', 'missing'] as const
  const labels = [
    'seed',
    'actor',
    'topic',
    'fork',
    'tick',
    'eligible',
    ...arms.flatMap((a) => counts.map((k) => a + '_' + k)),
    ...pairs.flatMap(([a, b]) =>
      ['', '_more', '_fewer', '_exposure', '_exposure_net', '_first'].map((k) => b + '_minus_' + a + k),
    ),
  ]
  return (
    [
      labels,
      ...rows.map((r) => [
        r.seed,
        r.actor,
        r.topic,
        r.fork,
        r.tick,
        Number(r.eligible),
        ...arms.flatMap((a) => counts.map((k) => r.arms[a][k])),
        ...pairs.flatMap(([a, b]) => {
          const g = difference(r, a, b)
          return [g.delta, g.more, g.fewer, g.exposure, g.exposureNet, g.first ?? '']
        }),
      ]),
    ]
      .map((line) => line.join(','))
      .join('\n') + '\n'
  )
}
