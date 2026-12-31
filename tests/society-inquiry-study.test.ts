import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { current } from '../src/society/metrics.ts'
import { book } from '../src/society/snapshot.ts'
import * as study from '../src/society/inquiry-study.ts'
import { arms } from '../src/society/inquiry.ts'

const start = advance(createSociety({ seed: 1115, audience: 'neighbors', rules: { checking: 0 } }), 2)

test('sample statistics distinguish conditional from population means and do not invent precision', () => {
  const r = study.paired([-4, -2, 0, 2], 8)
  assert.equal(r.mean, -1)
  assert.equal(r.allMean, -0.5)
  assert.deepEqual([r.lower, r.same, r.higher], [2, 1, 1])
  assert.ok(Math.abs(r.sd! - Math.sqrt(20 / 3)) < 0.00001)
  assert.ok(Math.abs(r.interval![0] + 3.53035) < 0.0001)
  assert.equal(study.paired([5], 2).interval, null)
  assert.equal(study.paired([], 2).mean, null)
  assert.equal(study.paired([], 2).allMean, 0)
  assert.throws(() => study.paired([1, 2], 1))
})
test('fixed-resident contrasts preserve direction and separate both kinds of change', () => {
  const row = study.measure(start, 9, 0)
  assert.equal(row.eligible, true)
  assert.equal(row.arms.A.acting, 30)
  assert.equal(row.arms.D.acting, 1)
  assert.equal(row.arms.D.held, 27)
  assert.equal(row.arms.B.reached, 1)
  const pair = study.difference(row, 'A', 'D')
  assert.deepEqual([pair.delta, pair.more, pair.fewer, pair.exposure, pair.exposureNet], [-29, 0, 29, 0, 0])
  assert.equal(study.difference(row, 'D', 'A').delta, 29)
  for (const a of arms)
    for (const b of arms)
      if (a !== b) {
        const { delta, more, fewer, exposureNet } = study.difference(row, a, b)
        assert.equal(delta, more - fewer + exposureNet)
        assert.equal(delta, row.arms[b].acting - row.arms[a].acting)
      }
  const unknown = study.seedStart(book(start), 3)
  const never = study.measure(unknown, 9, 0)
  assert.equal(never.eligible, false)
  assert.equal(never.arms.D.acting, current(advance(unknown)).acting)
  assert.deepEqual(never.arms.A, never.arms.C)
  const s = study.summarizeInquiry([row, never], 'A', 'D')
  assert.equal(s.mean, -29)
  assert.equal(s.allMean, -14.5)
  assert.equal(s.count, 1)
  assert.equal(s.total, 2)
  assert.throws(() => study.summarizeInquiry([row, row], 'A', 'D'))
  assert.throws(() => study.summarizeInquiry([row, { ...never, actor: 1 }], 'A', 'D'))
})
test('seed changes replay named interventions, never substitute another person or retarget a private move', () => {
  const w = apply(start, { role: 'god' }, { type: 'rules', patch: { checking: 0.15 } })
  const b = study.seedStart(book(w), 7)
  assert.equal(b.tick, 2)
  assert.equal(b.config.seed, 7)
  assert.equal(b.rules.checking, 0.15)
  assert.equal(b.config.rules.checking, 0)
  assert.deepEqual(b.commands, w.commands)
  const next = apply(
    start,
    { role: 'resident', id: 9 },
    { type: 'move', actor: 9, move: { topic: 0, talk: 'silent' } },
  )
  assert.throws(() => study.seedStart(book(next), 7), /居民操作/)
})
test('a sweep row can be matched to a replay using the numerical CSV alone plus design parameters', () => {
  const rows = [study.measure(start, 9, 0)]
  const csv = study.inquiryTable(rows)
  const [cols, data] = csv
    .trim()
    .split('\n')
    .map((line) => line.split(','))
  const row = Object.fromEntries(cols.map((key, i) => [key, data[i]]))
  assert.equal(row.seed, '1115')
  assert.equal(row.actor, '9')
  assert.equal(row.fork, '2')
  assert.equal(row.D_minus_A, '-29')
  assert.equal(row.D_minus_C, String(+row.D_acting - Number(row.C_acting)))
  assert.equal(row.D_held, '27')
  assert.equal(cols.length, data.length)
  assert.equal(new Set(cols).size, cols.length)
})

test('extra batch conditions are applied at the fork on the same prefix, with full replayable commands', () => {
  const batch = { base: book(start), actor: 9, topic: 0, first: 40000, total: 10, setting: 'resume' } as const
  const prefix = study.seedStart(book(start), 40000)
  const unchanged = study.batchStart({ ...batch, setting: 'keep' }, 40000)
  const resumed = study.batchStart(batch, 40000)
  assert.deepEqual(unchanged, prefix)
  assert.deepEqual(resumed.people, prefix.people)
  assert.deepEqual(resumed.messages, prefix.messages)
  assert.equal(resumed.rules.checking, 0.055)
  assert.equal(resumed.commands.at(-1)?.tick, 2)
  assert.deepEqual(resumed.commands.at(-1)?.op, { type: 'rules', patch: { checking: 0.055 } })
  assert.deepEqual(study.batchPoint(batch, 0), study.measure(resumed, 9, 0))
  assert.deepEqual(study.batchPoint({ ...batch, setting: 'quiet' }, 7).gaps.CD, {
    more: 0,
    fewer: 0,
    exposure: 0,
    exposureNet: 0,
    first: null,
  })
  assert.throws(() => study.batchStart(batch, 39999))
  assert.throws(() => study.batchPoint(batch, 10))
  assert.throws(() => study.batchPoint({ ...batch, total: 1001 }, 0))
  assert.throws(() => study.batchPoint({ ...batch, first: 0xffffffff }, 0))
  assert.throws(() => study.batchPoint({ ...batch, setting: 'other' as 'resume' }, 0))
})
test('drilling into a direction never redefines the sample or confuses temporary and opposing cases', () => {
  const rows = [30050, 30296, 30746, 3].map((seed) => study.measure(study.seedStart(book(start), seed), 9, 0))
  const select = (mode: study.Filter, left: 'A' | 'C' = 'C') =>
    study.reviewRows(rows, left, 'D', mode).map((r) => r.seed)
  assert.deepEqual(select('eligible'), [30050, 30296, 30746])
  assert.deepEqual(select('offset'), [30746])
  assert.ok(select('transient').includes(30050))
  assert.ok(!select('transient').includes(30746))
  assert.deepEqual(select('higher', 'A'), [30296])
  assert.deepEqual(
    study.reviewRows(rows, 'D', 'A', 'lower').map((r) => r.seed),
    [30296],
  )
  assert.equal(study.summarizeInquiry(rows, 'C', 'D').total, 4)
})
