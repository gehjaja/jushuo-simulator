import { current, tally } from './metrics.ts'
import { launch, progress, strategies, type Comparison } from './parallel.ts'
import { advance, createSociety } from './engine.ts'
import { equalJSON } from '../core/snapshot.ts'
import type { Society } from './types.ts'

export const metricLabels = {
  morning: '结束时缺席人数',
  ballot: '一名弃权者改投即可改变结果的比例',
  party: '结束时成团的比例',
  witness: '结束时仍持有盖章排班记录的人数',
  liar: '发言人的平均受信任度',
  erasure: '删档后的转述条数',
  babel: '东西两区平均词义倾向之差',
  utopia: '新进入敌对状态的有向关系次数',
  custom: '结束时选择肯定行动的人数',
}
export const precise = (n: number) => Number(n.toFixed(6))
function eventMetric(w: Society, fork: number) {
  const f = current(w)
  switch (w.config.scenario) {
    case 'ballot':
      return Number(tally(w).pivotal)
    case 'party':
      return Number(f.acting >= f.quorum)
    case 'witness':
      return w.people.filter((p) => p.memory.some((m) => m.topic === 0 && m.signed)).length
    case 'liar': {
      const edges = w.people.flatMap((p) => p.contacts.filter((c) => c.id === w.config.firstSpeaker))
      return precise(edges.reduce((s, e) => s + e.trust, 0) / (edges.length || 1))
    }
    case 'erasure':
      return w.messages.filter(
        (m) =>
          m.topic === 0 &&
          m.parent !== null &&
          m.side &&
          m.tick > Math.max(fork, w.issues[0].erased ?? w.tick),
      ).length
    case 'babel':
      return f.meaningGap
    case 'utopia':
      return w.events.filter((e) => e.kind === '敌对' && e.tick > fork).length
    default:
      return f.acting
  }
}

export function estimate(values: number[]) {
  if (!values.length || values.some((v) => !Number.isFinite(v))) throw new Error('需要至少一条有限的观测')
  const mean = values.reduce((s, v) => s + v, 0) / values.length
  if (values.length === 1) return { mean: precise(mean), se: null, interval: null }
  const deviations = values.reduce((s, v) => s + (v - mean) ** 2, 0)
  const se = Math.sqrt(deviations / (values.length * (values.length - 1)))
  return {
    mean: precise(mean),
    se: precise(se),
    interval: values.length >= 30 ? [precise(mean - 1.96 * se), precise(mean + 1.96 * se)] : null,
  }
}

export function trial(batch: Comparison) {
  const { fork, plan } = batch
  const base = batch.lanes[0].world
  const { seed, ...design } = base.config
  const criteria = strategies(base, plan)
  if (batch.lanes.length !== criteria.length) throw new Error('需要四个分支')
  const lanes = batch.lanes.map(({ id, world: w, title, changed }, index) => {
    if (
      w.tick !== design.duration ||
      w.tick <= fork ||
      !equalJSON(w.config, base.config) ||
      criteria[index].id !== id
    )
      throw new Error('对照实验尚未结束或条件不一致')
    if (!equalJSON(w.rules, { ...base.rules, ...criteria[index].patch })) throw new Error('存在额外干预')
    const f = current(w)
    const after = w.timeline.filter((frame) => frame.topic === 0 && frame.tick > fork)
    const gapSteps = after.reduce((s, f) => s + f.doubtingAction, 0)
    const knownPersonSteps = after.reduce((s, f) => s + f.know, 0)
    if (!knownPersonSteps) throw new Error('没有居民处理过初始议题')
    const peak = Math.max(...after.map((f) => f.doubtingAction))
    return {
      id,
      title,
      changed,
      event: eventMetric(w, fork),
      ever: Number(peak === design.population),
      finalAll: Number(f.doubtingAction === design.population),
      gap: precise(gapSteps / (design.population * after.length)),
      gapKnown: precise(gapSteps / knownPersonSteps),
      knownPersonSteps,
      doubtingPersonSteps: gapSteps,
      firstRead: after[0].know,
      firstAll: after.find((f) => f.doubtingAction === design.population)?.tick ?? null,
      peak,
      know: f.know,
      acting: f.acting,
      affirm: f.affirm,
      doubtingAction: f.doubtingAction,
      wrongMajority: f.wrongMajority,
      belief: f.belief,
      expectation: f.expectation,
      meanTrust: f.meanTrust,
      groups: f.groups,
      alliances: f.alliances,
      excluded: f.excluded,
      groupExclusions: f.groupExclusions,
      conflicts: f.conflicts,
      splits: w.events.filter((e) => e.tick > fork && e.kind === '分裂').length,
      origins: f.origins,
      receipts: f.receipts,
      forgotten: f.forgotten,
    }
  })
  return { seed, plan, fork, design, lanes }
}
export type Trial = ReturnType<typeof trial>
// Batch rows describe untouched scenarios. Reconstruct from their exact
// design rather than from whichever snapshot the researcher now has open.
export function playTrial(row: Trial) {
  const source = advance(createSociety({ ...row.design, seed: row.seed }), row.fork)
  const batch = progress(launch(source, row.fork, row.plan))
  if (!equalJSON(trial(batch), row)) throw new Error('复算指标与原记录不一致，无法回放')
  return batch
}
export function summarize(runs: Trial[]) {
  if (!runs.length) throw new Error('没有实验记录')
  const [{ plan, fork, design }] = runs
  if (new Set(runs.map((s) => s.seed)).size !== runs.length) throw new Error('种子重复')
  for (const run of runs) {
    if (
      !equalJSON(run.design, design) ||
      run.plan !== plan ||
      run.fork !== fork ||
      run.lanes.map((l) => l.id).join('') !== 'ABCD'
    )
      throw new Error('不能合并不同的实验')
  }
  const lanes = runs[0].lanes.map(({ id, title, changed }, i) => {
    const items = runs.map((r) => r.lanes[i])
    const pairs = items.map((item, j) => item.gap - runs[j].lanes[0].gap)
    const eventPairs = items.map((item, j) => item.event - runs[j].lanes[0].event)
    const higher = pairs.filter((d) => d > 0).length
    const lower = pairs.filter((d) => d < 0).length
    return {
      id,
      title,
      changed,
      ever: items.filter((l) => l.ever).length,
      finalAll: items.filter((l) => l.finalAll).length,
      event: estimate(items.map((l) => l.event)),
      eventDifference: estimate(eventPairs),
      gap: estimate(items.map((l) => l.gap)),
      gapKnown: estimate(items.map((l) => l.gapKnown)),
      allInformed: items.filter((l) => l.know === design.population).length,
      difference: estimate(pairs),
      higher,
      lower,
      tied: items.length - higher - lower,
      acting: estimate(items.map((l) => l.acting)),
      know: estimate(items.map((l) => l.know)),
      meanTrust: estimate(items.map((l) => l.meanTrust)),
      groups: estimate(items.map((l) => l.groups)),
      excluded: estimate(items.map((l) => l.excluded)),
      groupExclusions: estimate(items.map((l) => l.groupExclusions)),
      splits: estimate(items.map((l) => l.splits)),
      belief: estimate(items.map((l) => l.belief)),
      expectation: estimate(items.map((l) => l.expectation)),
    }
  })
  return { plan, fork, design, metric: metricLabels[design.scenario], n: runs.length, lanes }
}
export type Summary = ReturnType<typeof summarize>
