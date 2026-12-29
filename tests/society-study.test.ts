import test from 'node:test'
import assert from 'node:assert/strict'
import { createSociety } from '../src/society/engine.ts'
import { launch, progress } from '../src/society/parallel.ts'
import { sceneIds } from '../src/society/scenarios.ts'
import { estimate, summarize, trial } from '../src/society/study.ts'

const run = (seed: number, plan: 'institutions' | 'behavior' = 'institutions') =>
  trial(progress(launch(createSociety({ seed }), 0, plan)))
test('the paired study distinguishes a transient unanimous gap from its endpoint', () => {
  const first = run(42)
  assert.equal(first.lanes[0].ever, 1)
  assert.equal(first.lanes[0].finalAll, 0)
  assert.ok(first.lanes[0].gap > 0)
  assert.equal(first.lanes[1].gap, 0)
  const second = run(7)
  const result = summarize([first, second])
  assert.equal(result.n, 2)
  assert.equal(result.lanes[0].difference.mean, 0)
  assert.equal(result.lanes[0].ever, first.lanes[0].ever + second.lanes[0].ever)
  assert.equal(
    result.lanes[1].difference.mean,
    estimate([first, second].map((r) => r.lanes[1].gap - r.lanes[0].gap)).mean,
  )
  assert.equal(result.lanes[1].lower, 2)
  assert.equal(result.lanes[1].higher, 0)
  assert.deepEqual(estimate([3]), { mean: 3, se: null, interval: null })
  assert.equal(estimate([1, 2, 3]).mean, 2)
  assert.equal(estimate([1, 2, 3]).se, 0.57735)
  assert.equal(estimate([4, 4, 4]).se, 0)
  assert.throws(() => estimate([]))
})
test('only finished worlds, paired seeds and comparable designs enter a study', () => {
  const a = run(4)
  assert.throws(() => trial(launch(createSociety())))
  assert.throws(() => summarize([]))
  assert.throws(() => summarize([a, a]))
  assert.throws(() => summarize([a, run(3, 'behavior')]))
  const other = run(6)
  other.lanes.reverse()
  assert.throws(() => summarize([a, other]))
  const different = trial(progress(launch(createSociety({ seed: 7, population: 22 }))))
  assert.throws(() => summarize([a, different]))
})
test('all scripted observations can be computed for all four synchronized branches', () => {
  for (const scenario of sceneIds) {
    const t = trial(progress(launch(createSociety({ scenario, seed: 0 }))))
    const summary = summarize([t])
    assert.ok(summary.metric)
    assert.ok(t.lanes.every((l) => Number.isFinite(l.event) && l.gap <= 1 && l.gap >= 0))
    assert.deepEqual(
      summary.lanes.map((l) => l.id),
      ['A', 'B', 'C', 'D'],
    )
  }
})
test('the study report interprets transience, constraints and exclusion counts from the supplied runs', async () => {
  const { summaryText } = await import('../src/society/study-report.ts')
  const sample = (scenario: 'party' | 'morning' | 'utopia') =>
    summarize([trial(progress(launch(createSociety({ scenario, seed: 42 }), 0, 'script')))])
  const md = summaryText({ seeds: [42], samples: [sample('morning'), sample('party'), sample('utopia')] })
  assert.match(md, /早八.*1 组曾.*末步.*0 组/)
  assert.match(md, /9 人.*直接.*成团/)
  assert.match(md, /集体排斥/)
  assert.match(md, /新增敌对/)
  assert.doesNotMatch(md, /100 组|6800 个|undefined|NaN/)
})
test('the exact four-world comparison can be reconstructed from a single matching trial row', async () => {
  const { playTrial } = await import('../src/society/study.ts')
  const row = trial(
    progress(
      launch(
        createSociety({ seed: 301, scenario: 'custom', population: 8, rules: { pressure: 0.6 } }),
        0,
        'behavior',
      ),
    ),
  )
  const again = playTrial(row)
  assert.deepEqual(trial(again), row)
  assert.equal(again.lanes[0].world.config.seed, 301)
  const bad = structuredClone(row)
  bad.lanes[0].peak++
  assert.throws(() => playTrial(bad), /复算/)
})
test('the all-population denominator does not turn unexposed residents into negative decisions', () => {
  const batch = progress(launch(createSociety({ seed: 11, audience: 'neighbors' }), 0, 'script'))
  const record = trial(batch)
  const b = record.lanes[1]
  const readings = batch.lanes[1].world.timeline.slice(1)
  const total = readings.reduce((n, r) => n + r.know, 0)
  const gaps = readings.reduce((n, r) => n + r.doubtingAction, 0)
  assert.equal(b.knownPersonSteps, total)
  assert.equal(b.doubtingPersonSteps, gaps)
  assert.equal(b.firstAll, 11)
  assert.equal(b.firstRead, 8)
  assert.equal(b.gapKnown, Number((gaps / total).toFixed(6)))
  assert.ok(b.gapKnown > b.gap)
  const summary = summarize([record])
  assert.equal(summary.lanes[1].allInformed, 1)
  assert.equal(summary.lanes[1].gapKnown.mean, b.gapKnown)
  assert.equal(record.lanes[0].firstAll, null)
})
