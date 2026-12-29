import { journal, replay } from './snapshot.ts'
import { differences, measure, trace, explainSelection } from './metrics.ts'
import { observationFor, track, matchesClaim, type Observation } from './observation.ts'
import type { Pair } from './experiment.ts'
import type { World } from './types.ts'
import { inRange } from './world.ts'

export const arms = ['baseline', 'relaxed'] as const
export type Arm = (typeof arms)[number]
export type ObservationOptions = {
  leftTopic?: number
  rightTopic?: number
  phrase?: string
  exactImpact?: boolean
}

function paired({ baseline, relaxed }: Pair) {
  if (baseline.tick !== relaxed.tick || !differences(baseline, relaxed).sameOrigin)
    throw new Error('配对实验要求相同初始条件、投放记录和结束时刻')
}

export function rerunnable(pair: Pair) {
  paired(pair)
  for (const side of arms) {
    if (pair[side].commands.some((c) => c.kind !== 'inject' && c.kind !== 'rules'))
      throw new Error('有模型输出或旧版历史的分支不能跨种子套用记录')
  }
}

// Keep every intervention at its recorded time. The new seed only regenerates the
// initial state and the residents' local random streams.
export function reseed(pair: Pair, seed: number): Pair {
  rerunnable(pair)
  const run = (w: World) => replay({ ...journal(w), config: { ...w.config, seed } }, w.tick)
  return { baseline: run(pair.baseline), relaxed: run(pair.relaxed) }
}

function evaluate(world: World, topic: number, observation: Observation) {
  const m = measure(world, topic)
  const match = track(world, topic, observation)
  const initial = match?.origin === 'input'
  const first =
    match && !initial
      ? {
          ...match,
          name: world.residents[match.actor].name,
          trace: trace(world, match.message).map((msg) => {
            const entry = world.log.find((e) => e.outputs.includes(msg.id))
            return {
              tick: msg.tick,
              hop: msg.hop,
              from: world.residents[msg.from].name,
              to: world.residents[msg.to].name,
              actor: msg.from,
              recipient: msg.to,
              text: msg.text,
              mutation: msg.mutation,
              ...(entry?.evidence?.evolution
                ? { selection: entry.evidence.evolution, choice: explainSelection(world, entry) }
                : {}),
            }
          }),
        }
      : null
  const root = world.topics[topic]
  const added = new Set<string>(),
    inferences = new Set<string>()
  const considered = world.log.some(
    (e) => e.topic === topic && e.evidence?.evolution?.pool.some((r) => r.id === 'consequence'),
  )
  let exact = false,
    expanded = false
  for (const msg of world.messages) {
    if (msg.topic !== topic || !msg.hop) continue
    if (msg.mutation === '范围扩大') expanded = true
    if (msg.mutation === '后果推断') inferences.add(msg.impact)
    if (msg.impact !== '未说明' && msg.impact !== root.impact) added.add(msg.impact)
    if (
      !initial &&
      observation.mode !== 'novel' &&
      matchesClaim(msg, root, observation) &&
      [msg.event, msg.impact].some((s) => s.trim() === observation.phrase)
    )
      exact = true
  }
  return {
    hit: !!first,
    initial,
    exact,
    first,
    relayed: !!first?.relayed,
    retained: !!first?.retained,
    expanded,
    considered,
    inferred: inferences.size > 0,
    reach: m.reach,
    distortion: m.distortion,
    versions: m.variants.length,
    slotDeviation: m.slotDeviation,
    changedShare: m.changedShare,
    trustChange: m.trustChange,
    deliveries: m.deliveries,
    cancellation: !!m.cancellation && m.cancellation.origin !== 'input',
    newImpacts: [...added],
    inferences: [...inferences],
  }
}

export function rowFor(pair: Pair, options: ObservationOptions = {}) {
  paired(pair)
  const { leftTopic = 0, rightTopic = 0, phrase = '' } = options
  if (leftTopic !== rightTopic || !pair.baseline.topics[leftTopic])
    throw new Error('请在两侧选择同一条已投放的事件')
  const observation = observationFor(pair.baseline, leftTopic, phrase, options.exactImpact)
  return {
    seed: pair.baseline.config.seed,
    baseline: evaluate(pair.baseline, leftTopic, observation),
    relaxed: evaluate(pair.relaxed, rightTopic, observation),
  }
}

export type Row = ReturnType<typeof rowFor>
type Sample = Row['baseline']
const rounded = (v: number) => Number(v.toFixed(8))

function histogram(samples: Sample[], field: 'newImpacts' | 'inferences') {
  const counts = new Map<string, number>()
  for (const s of samples) for (const str of s[field]) counts.set(str, (counts.get(str) ?? 0) + 1)
  return [...counts].map(([text, worlds]) => ({ text, worlds })).sort((a, b) => b.worlds - a.worlds)
}

function stats(samples: Sample[]) {
  const count = (fn: (s: Sample) => boolean) => samples.filter(fn).length
  const average = (fn: (s: Sample) => number) =>
    rounded(samples.reduce((total, s) => total + fn(s), 0) / samples.length)
  return {
    hits: count((s) => s.hit),
    initial: count((s) => s.initial),
    exact: count((s) => s.exact),
    cancellations: count((s) => s.cancellation),
    expanded: count((s) => s.expanded),
    considered: count((s) => s.considered),
    inferred: count((s) => s.inferred),
    retained: count((s) => s.retained),
    relayed: count((s) => s.relayed),
    directCustom: count((s) => s.first?.origin === 'custom'),
    meanDistortion: average((s) => s.distortion),
    meanReach: average((s) => s.reach),
    meanVersions: average((s) => s.versions),
    meanSlotDeviation: average((s) => s.slotDeviation),
    meanChangedShare: average((s) => s.changedShare),
    meanTrustChange: average((s) => s.trustChange),
    newImpacts: histogram(samples, 'newImpacts'),
    inferences: histogram(samples, 'inferences'),
  }
}

export function summarize(rows: Row[]) {
  const n = rows.length
  if (!n || new Set(rows.map((r) => r.seed)).size !== n) throw new Error('请提供互不重复的种子')
  for (const r of rows) inRange(r.seed, 0, 4294967295)
  const count = (a: boolean, b: boolean) =>
    rows.filter((row) => row.baseline.hit === a && row.relaxed.hit === b).length
  const delta = (key: 'distortion' | 'reach' | 'versions' | 'slotDeviation' | 'trustChange') =>
    rounded(rows.reduce((sum, r) => sum + r.relaxed[key] - r.baseline[key], 0) / n)
  const onlyA = count(true, false),
    onlyB = count(false, true)
  return {
    seedCount: n,
    baseline: stats(rows.map((row) => row.baseline)),
    relaxed: stats(rows.map((row) => row.relaxed)),
    paired: {
      neither: count(false, false),
      onlyA,
      onlyB,
      both: count(true, true),
      distortionHigher: rows.filter((r) => r.relaxed.distortion > r.baseline.distortion).length,
      distortionEqual: rows.filter((r) => r.relaxed.distortion === r.baseline.distortion).length,
      distortionLower: rows.filter((r) => r.relaxed.distortion < r.baseline.distortion).length,
      hitDifference: rounded((onlyB - onlyA) / n),
      distortion: delta('distortion'),
      reach: delta('reach'),
      versions: delta('versions'),
      slotDeviation: delta('slotDeviation'),
      trustChange: delta('trustChange'),
    },
  }
}

export type Summary = ReturnType<typeof summarize>
