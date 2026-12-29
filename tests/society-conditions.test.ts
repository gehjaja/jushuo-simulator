import test from 'node:test'
import assert from 'node:assert/strict'
import { createSociety, apply, advance } from '../src/society/engine.ts'
import { launch, progress, saveComparison, resumeComparison, report } from '../src/society/parallel.ts'
import { current } from '../src/society/metrics.ts'
import { trial } from '../src/society/study.ts'

test('an archive check comparison isolates curiosity and can sustain a gap at the endpoint', () => {
  const base = createSociety()
  const experiment = progress(launch(base, 0, 'script'))
  const [a, b, c, d] = experiment.lanes
  assert.deepEqual(a.world, advance(base))
  assert.deepEqual(b.world.rules, { ...a.world.rules, checking: 0 })
  assert.deepEqual(c.world.rules, { ...a.world.rules, checking: 0.02 })
  assert.deepEqual(d.world.rules, { ...a.world.rules, checking: 0.2 })
  assert.equal(current(b.world).doubtingAction, 30)
  assert.equal(current(a.world).doubtingAction, 0)
  assert.deepEqual(resumeComparison(saveComparison(experiment)), experiment)
})
test('starter count is the only party intervention, without silencing the volunteers', () => {
  const w = createSociety({ scenario: 'party', seed: 42 })
  const group = launch(w, 0, 'script')
  const first = progress(group, 1)
  assert.deepEqual(
    first.lanes.map((l) => current(l.world).acting),
    [0, 1, 3, 9],
  )
  for (const l of first.lanes) {
    assert.deepEqual(l.world.rules, w.rules)
    assert.deepEqual(l.world.messages, first.lanes[0].world.messages)
  }
  const end = progress(first)
  const result = trial(end)
  assert.equal(result.lanes[0].event, 0)
  assert.equal(result.lanes[1].event, 1)
  assert.deepEqual(resumeComparison(saveComparison(end)), end)
  assert.deepEqual(
    report(end).rows.map((r) => r.changed),
    [false, true, true, true],
  )
})
test('scripted registration never replaces an action already submitted by the player', () => {
  const w = apply(
    createSociety({ scenario: 'party' }),
    { role: 'resident', id: 0 },
    { type: 'move', actor: 0, move: { topic: 0, talk: 'silent', act: false } },
  )
  const group = launch(w, 0, 'script')
  for (const l of group.lanes) assert.deepEqual(l.world.pending[0], w.pending[0])
  assert.equal(group.lanes[1].world.pending[1].act, true)
})
test('the script-specific conditions vary only material supply, wording changes or pressure', () => {
  for (const [scenario, key, values] of [
    ['utopia', 'resources', [0.5, 1, 3]],
    ['babel', 'mutation', [0, 0.15, 0.75]],
    ['ballot', 'pressure', [0, 0.5, 1]],
  ] as const) {
    const w = createSociety({ scenario, seed: 6 })
    const group = launch(w, 0, 'script')
    group.lanes.slice(1).forEach((l, i) => assert.deepEqual(l.world.rules, { ...w.rules, [key]: values[i] }))
    assert.deepEqual(resumeComparison(saveComparison(group)), group)
  }
})
