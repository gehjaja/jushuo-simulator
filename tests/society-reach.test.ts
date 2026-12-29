import test from 'node:test'
import assert from 'node:assert/strict'
import { createSociety } from '../src/society/engine.ts'
import { trial, summarize } from '../src/society/study.ts'
import { launch, progress } from '../src/society/parallel.ts'
import { pairedCSV } from '../src/society/study-report.ts'
import { endpoints, checkRun } from '../src/society/reach.ts'
test('the paired binary comparison uses only discordant matches, with exact small-sample probabilities', () => {
  const p = endpoints(
    [
      [0, 1],
      [1, 1],
      [0, 1],
      [0, 1],
      [0, 0],
    ],
    true,
  )
  assert.equal(p.onlyA, 0)
  assert.equal(p.onlyB, 3)
  assert.equal(p.both, 1)
  assert.equal(p.neither, 1)
  assert.equal(p.difference, 0.6)
  assert.equal(p.p, 0.25)
  assert.equal(endpoints([[0, 1]], false).p, null)
  assert.equal(
    endpoints(
      [
        [1, 1],
        [0, 0],
      ],
      true,
    ).p,
    null,
  )
  assert.throws(() => endpoints([], true))
  assert.throws(() => endpoints([[2, 1]], true))
})
test('a reach comparison joins by seed, verifies the exact opening and refuses altered or missing pairs', () => {
  const seeds = [5, 11, 15]
  const rows = seeds.map((seed) =>
    trial(progress(launch(createSociety({ seed, audience: 'neighbors' }), 0, 'script'))),
  )
  const s = summarize(rows)
  const csv = pairedCSV(rows.slice().reverse())
  const result = checkRun(csv, seeds, s, 'neighbors', false)
  assert.deepEqual(result.localHits, [11, 15])
  assert.equal(result.pair?.onlyB, 2)
  assert.equal(result.pair?.p, null)
  assert.equal(result.lanes[1].terminal, 2)
  assert.throws(() => checkRun(csv, seeds, s, 'all', false))
  assert.throws(() => checkRun(pairedCSV(rows.slice(1)), seeds, s, 'neighbors', false))
  assert.throws(() => checkRun(pairedCSV([...rows, rows[0]]), seeds, s, 'neighbors', false))
  const invalid = structuredClone(rows)
  invalid[1].lanes[1].finalAll = 0
  assert.throws(() => checkRun(pairedCSV(invalid), seeds, s, 'neighbors', false))
})
