import test from 'node:test'
import assert from 'node:assert/strict'
import { permutations, variation, checksFor, aggregateChecks } from '../scripts/robustness.ts'
import { prepare, runCell } from '../src/coverage.ts'
import { conditions } from '../src/conditions.ts'
import { rosters } from '../src/core/knowledge.ts'
import { removalEffects } from '../scripts/interventions.ts'
import archive from '../experiments/knowledge-results.json' with { type: 'json' }
import sensitivity from '../experiments/knowledge-robustness.json' with { type: 'json' }

test('word order checks preserve the knowledge of every actor and every available word', () => {
  const truth = runCell(prepare(conditions()[1].spec), { mode: 'independent', percent: 50 }, 216)
  const actual = new Set<string>()
  for (const order of permutations) {
    const pair = variation(216, order)
    const a = pair.baseline
    actual.add(a.config.agenda![0].activity + a.rules.evolution.responses.join(','))
    for (const item of truth.baseline.config.agenda!) {
      const index = a.config.agenda!.findIndex((m) => m.activity === item.activity)
      assert.deepEqual(
        rosters(a)[index],
        rosters(truth.baseline)[truth.baseline.config.agenda!.indexOf(item)],
      )
    }
    assert.deepEqual(a.topics, truth.baseline.topics)
    assert.deepEqual(a.rules.evolution.responses.slice().sort(), ['取消', '推迟', '调整'].sort())
    assert.deepEqual(pair.relaxed.config, a.config)
    assert.ok(!JSON.stringify(a.config).includes('学校取消夜跑'))
  }
  assert.equal(actual.size, 12)
})

test('unchanged order matches the archived paired run. Disabled and shifted controls produce no target', () => {
  const samples = [216, 217, 331].map(checksFor)
  const report = aggregateChecks(samples)
  assert.equal(report.conditions.length, 15)
  const original = report.conditions[0]
  assert.deepEqual(original.baseline, [331])
  assert.deepEqual(original.relaxed, [216, 217, 331])
  for (const id of ['shifted', 'disabled']) {
    const c = report.conditions.find((row) => row.id === id)!
    assert.deepEqual(c.baseline, [])
    assert.deepEqual(c.relaxed, [])
  }
  const transfer = report.conditions.find((row) => row.id === 'transfer')!
  assert.deepEqual(transfer.relaxed, original.relaxed)
  assert.deepEqual(transfer.baseline, original.baseline)
  assert.throws(() => aggregateChecks([samples[0], samples[0]]))
})

test('removal analysis accounts for every original hit, matches raw slot changes, and does not merge overlapping seeds', () => {
  const original = archive.series.holdout.cells['independent-50']
  const { rows, summary } = removalEffects(prepare(conditions()[1].spec), {
    baseline: original.baseline.seeds,
    relaxed: original.relaxed.seeds,
  })
  assert.deepEqual(summary, sensitivity.removals)
  assert.equal(rows.length, 21)
  assert.equal(new Set(rows.map((r) => r.seed)).size, 18)
  assert.equal(rows.filter((r) => r.seed === 331).length, 2)
  assert.equal(rows.filter((r) => r.gone && r.sameRoutes).length, 21)
  assert.equal(rows.filter((r) => r.effect === 'higher').length, 14)
  assert.equal(rows.filter((r) => r.effect === 'same').length, 7)
  for (const r of rows) {
    assert.equal(r.after.basisPoints - r.before.basisPoints, 1750 * (r.after.time - r.before.time))
    assert.equal(r.effect === 'higher', r.mutation === '时间偏移')
    assert.equal(r.effect === 'same', r.impact === '学校取消体能训练')
  }
  const first = rows[0]
  assert.deepEqual(
    [first.seed, first.arm, first.name, first.before.distortion, first.after.distortion],
    [216, 'relaxed', '顾然', 0.2256, 0.2388],
  )
  assert.equal(first.after.time - first.before.time, 3)
  assert.throws(() => removalEffects(prepare(conditions()[1].spec), { baseline: [216], relaxed: [] }))
})
