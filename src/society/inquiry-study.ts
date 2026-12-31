import { inRange } from '../core/world.ts'
import { advance } from './engine.ts'
import { arms, canAsk, compareAt, inquiryWorld, receiptAt, runInquiry, type Arm } from './inquiry.ts'
import { current } from './metrics.ts'
import { replay } from './snapshot.ts'
import type { Book, Society } from './types.ts'

export const pairs = arms.flatMap((a, i) => arms.slice(i + 1).map((b) => [a, b] as const))

// A referenced message number may denote a completely different sender or
// topic after reseeding. Do not carry a player's choices between networks.
export function seedStart(base: Book, seed: number) {
  if (base.commands.some(({ op }) => op.type === 'move'))
    throw new Error('起点包含居民操作，换种子可能改变其视野。请回到这次操作之前。')
  return replay({ ...base, config: { ...base.config, seed } })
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
