import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { arms, inquiryWorld, runInquiry, type Inquiry } from '../src/society/inquiry.ts'
import { exampleInquiry } from '../src/society/inquiry-record.ts'
import { sceneIds } from '../src/society/scenarios.ts'
import { localProbe } from '../src/society/inquiry-probe.ts'

const example = (seed: number) => runInquiry(exampleInquiry(seed).start, 9)

test('a single speech cue can reverse the last choice without a delivery from the focal receipt', () => {
  const run = example(30296)
  const before = structuredClone(run.lanes.D.at(-1))
  const a = localProbe(run, 'A', 14, 12)
  const d = localProbe(run, 'D', 14, 12)
  assert.ok(a.status === 'ready' && d.status === 'ready')
  assert.deepEqual([a.focal.length, d.focal.length], [0, 0])
  assert.deepEqual(a.cues, [{ from: 10, via: 'speech', message: 49, value: 0.06 }])
  assert.deepEqual(d.cues, [{ from: 10, via: 'speech', message: 56, value: 0.94 }])
  assert.equal(a.rows.actual.state, 'no')
  assert.deepEqual(d.rows.actual, {
    state: 'yes',
    belief: 0.2783,
    expectation: 0.7506,
    score: 0.6044,
    threshold: 0.5457,
  })
  assert.deepEqual(d.rows.withoutReceipt, d.rows.actual)
  assert.deepEqual(d.rows.withoutPeers, {
    state: 'no',
    belief: 0.2783,
    expectation: 0.5,
    score: 0.4314,
    threshold: 0.5457,
  })
  assert.deepEqual(run.lanes.D.at(-1), before)
})
test('one-step probe uses decision-time readings, not newly delivered evidence, and removes only the current receipt family', () => {
  const run = example(1115)
  assert.equal(localProbe(run, 'D', 9, 2).status, 'fork')
  const d3 = localProbe(run, 'D', 9, 3)
  const d4 = localProbe(run, 'D', 9, 4)
  assert.ok(d3.status === 'ready' && d4.status === 'ready')
  assert.equal(d3.focal.length, 0)
  assert.equal(d4.focal.length, 1)
  assert.equal(d4.rows.actual.belief, 0.015)
  assert.equal(d4.rows.withoutPeers.belief, 0.015)
  assert.notEqual(d4.rows.withoutReceipt.belief, 0.015)
  const prior = inquiryWorld(run, 'D', 3)
  for (const cue of d4.cues) {
    if (cue.via === 'action') assert.ok(prior.people[9].signals.some((s) => s.from === cue.from))
    else assert.ok(d4.retained.includes(cue.message))
  }
  assert.equal(new Set(d4.cues.map((c) => c.from)).size, d4.cues.length)
  const hidden = run.lanes.D.slice(0, 3)
  const clipped = { ...run, lanes: { D: hidden } } as Inquiry
  assert.deepEqual(localProbe(clipped, 'D', 9, 4), d4)
  assert.throws(() => localProbe(run, 'D', -1, 4))
  assert.throws(() => localProbe(run, 'D', 9, 13))
})
test('no unobserved choice is presented as a free decision and no reading is revived by a mask', () => {
  const run = example(30296)
  assert.equal(localProbe(run, 'D', 14, 11).status, 'unread')
  const start = apply(
    exampleInquiry().start,
    { role: 'resident', id: 9 },
    { type: 'move', actor: 9, move: { topic: 0, act: true, talk: 'silent' } },
  )
  const fixed = runInquiry(start, 0)
  assert.equal(localProbe(fixed, 'A', 9, 3).status, 'manual')
  assert.equal(localProbe(fixed, 'A', 9, 4).status, 'ready')
  const small = runInquiry(
    advance(createSociety({ seed: 1115, audience: 'neighbors', rules: { capacity: 1, checking: 0 } }), 2),
    9,
  )
  const point = localProbe(small, 'D', 9, 4)
  assert.ok(point.status === 'ready')
  assert.equal(point.retained.length, 1)
  assert.equal(point.focal.length, 1)
  const prev = inquiryWorld(small, 'D', 3).people[9].minds[0]
  assert.equal(point.rows.withoutReceipt.belief, Number((prev.belief * 0.63 + 0.5 * 0.37).toFixed(4)))
})
test('local probes reproduce actual decisions under all mechanisms and never use a hidden claim', () => {
  for (const scenario of sceneIds) {
    const start = advance(createSociety({ scenario, seed: 42, population: 12, duration: 6 }), 2)
    const run = runInquiry(start, 0)
    for (const arm of arms)
      for (let t = 3; t <= 6; t++)
        for (const id of [0, 5, 11]) {
          const w = inquiryWorld(run, arm, t)
          const m = w.people[id].minds[0]
          const x = localProbe(run, arm, id, t)
          if (!m.heard) {
            assert.equal(x.status, 'unread')
            continue
          }
          assert.ok(x.status === 'ready')
          assert.deepEqual(x.rows.actual, {
            state: m.act ? 'yes' : 'no',
            belief: m.belief,
            expectation: m.expectation,
            score: m.score,
            threshold: m.threshold,
          })
          assert.equal(x.cues.length, m.peerCount)
          assert.deepEqual(x.retained, m.used)
          if (!x.focal.length) assert.deepEqual(x.rows.actual, x.rows.withoutReceipt)
          assert.equal(x.rows.withoutPeers.belief, x.rows.actual.belief)
        }
  }
})
