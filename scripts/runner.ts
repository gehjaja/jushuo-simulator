import { strict as assert } from 'node:assert'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { advance } from '../src/core/engine.ts'
import { pairedExperiment, type Pair } from '../src/core/experiment.ts'
import { differences, measure } from '../src/core/metrics.ts'
import { buildComparison } from '../src/core/report.ts'
import { rowFor, summarize, arms, type Row } from '../src/core/batch.ts'
import { observationFor } from '../src/core/observation.ts'
import { replay, restore, serialize } from '../src/core/snapshot.ts'
import { parseScenario, type Scenario } from '../src/conditions.ts'
export { original } from '../src/conditions.ts'
import type { World } from '../src/core/types.ts'

export async function readScenario(path: string): Promise<Scenario> {
  return parseScenario(await readFile(path, 'utf8'))
}

// Shared CLI checks. No expected outcome is an acceptance condition.
export function audit(pair: Pair) {
  const { baseline: a, relaxed: b } = pair
  const diff = differences(a, b)
  assert.ok(diff.sameOrigin)
  assert.deepEqual(diff.rules, a.rules.mutation === b.rules.mutation ? [] : ['mutation'])
  assert.deepEqual(diff.earlierRules, [])
  const before = replay(a, 0),
    after = replay(b, 0)
  assert.deepEqual(before.residents, after.residents)
  assert.deepEqual(before.messages, after.messages)
  assert.deepEqual(before.topics, after.topics)
  for (const key of arms) {
    const w = pair[key]
    assert.equal(w.tick, w.config.duration)
    assert.ok(w.commands.every((c) => c.tick === 0 && (c.kind === 'inject' || c.kind === 'rules')))
    assert.deepEqual(restore(serialize(w)), w)
    assert.deepEqual(advance(replay(w, Math.floor(w.tick / 2)), w.tick), w)
    const m = measure(w)
    assert.equal(
      m.variants.reduce((sum, v) => sum + v.count, 0),
      w.messages.length,
    )
  }
  return before
}

export function comparison(pair: Pair, phrase?: string, exactImpact = false) {
  const { branches, ...description } = buildComparison(pair.baseline, pair.relaxed, { phrase, exactImpact })
  return {
    config: pair.baseline.config,
    original: pair.baseline.topics[0].text,
    ...description,
    baseline: branches[0],
    relaxed: branches[1],
  }
}
export const saveJSON = (path: string, data: unknown) => writeFile(path, JSON.stringify(data, null, 2) + '\n')

export async function writeExample(dir: string, pair: Pair, phrase?: string, exactImpact = false) {
  const result = comparison(pair, phrase, exactImpact)
  await mkdir(dir, { recursive: true })
  for (const key of arms) await writeFile(join(dir, key + '.snapshot.json'), serialize(pair[key]))
  await saveJSON(join(dir, 'comparison.json'), result)
  return result
}

export type AuditHook = (seed: number, w: World, pair: Pair, row: Row) => void
export function sweep(scenario: Scenario, seeds: number[], check?: AuditHook) {
  const { spec, phrase, exactImpact } = scenario
  const rows = seeds.map((seed) => {
    const pair = pairedExperiment(spec, seed)
    const initial = audit(pair)
    const row = rowFor(pair, { phrase, exactImpact })
    check?.(seed, initial, pair, row)
    return row
  })
  const example = pairedExperiment(spec, seeds[0])
  const summary = summarize(rows)
  return {
    ...summary,
    observation: observationFor(example.baseline, 0, phrase, exactImpact),
    experiment: spec,
    rules: { baseline: example.baseline.rules, relaxed: example.relaxed.rules },
    baseline: { ...summary.baseline, mutation: example.baseline.rules.mutation },
    relaxed: { ...summary.relaxed, mutation: example.relaxed.rules.mutation },
    runs: rows,
  }
}

export type Sweep = ReturnType<typeof sweep>

// The CSV contains numeric fields only. All original prose, edits and chains live in JSON.
export function csv(rows: Row[]) {
  const fields = [
    'hit',
    'initial',
    'exact',
    'relayed',
    'retained',
    'expanded',
    'considered',
    'inferred',
    'reach',
    'distortion',
    'slotDeviation',
    'changedShare',
    'versions',
    'trustChange',
    'deliveries',
  ] as const
  const header = [
    'seed',
    ...arms.flatMap((arm) =>
      [...fields, 'firstTick', 'firstActor', 'audience', 'retainedCount'].map((k) => arm + '_' + k),
    ),
  ]
  const values = rows.map((row) => [
    row.seed,
    ...arms.flatMap((key) => {
      const r = row[key]
      return [
        ...fields.map((k) => Number(r[k])),
        r.first?.tick ?? '',
        r.first?.actor ?? '',
        r.first?.audience ?? 0,
        r.first?.retained ?? 0,
      ]
    }),
  ])
  return [header, ...values].map((row) => row.join(',')).join('\n') + '\n'
}

export async function writeSweep(dir: string, report: Sweep) {
  await mkdir(dir, { recursive: true })
  await saveJSON(join(dir, 'sensitivity.json'), report)
  await writeFile(join(dir, 'pairs.csv'), csv(report.runs))
}
