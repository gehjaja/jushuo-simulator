import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { advance, apply, createSociety, step } from '../src/society/engine.ts'
import { current } from '../src/society/metrics.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
import * as inquiry from '../src/society/inquiry.ts'

const demo = () => advance(createSociety({ seed: 1115, audience: 'neighbors', rules: { checking: 0 } }), 2)
test('each branch replaces only one communication and preserves the start, delayed delivery and historical endpoints', () => {
  const w = demo()
  const original = structuredClone(w)
  const trial = inquiry.runInquiry(w, 9, 0)
  for (const key of inquiry.arms) {
    const start = inquiry.inquiryWorld(trial, key, 2)
    assert.equal(start.commands.length, 1)
    assert.equal(start.pending[9].act, undefined)
    assert.deepEqual(start.timeline, w.timeline)
    assert.deepEqual(
      current(inquiry.inquiryWorld(trial, key, 3)).people,
      current(inquiry.inquiryWorld(trial, 'A', 3)).people,
    )
    const end = inquiry.inquiryWorld(trial, key, 12)
    assert.deepEqual(restore(serialize(end, true)), end)
    assert.equal(end.commands.length, 1)
    assert.deepEqual(end.rules, w.rules)
  }
  assert.deepEqual(w, original)
  assert.equal(current(inquiry.inquiryWorld(trial, 'A', 12)).acting, 30)
  assert.equal(current(inquiry.inquiryWorld(trial, 'D', 12)).acting, 1)
  assert.equal(current(inquiry.inquiryWorld(trial, 'B', 4)).people[9].belief, 0.015)
  assert.equal(current(inquiry.inquiryWorld(trial, 'C', 4)).people[9].belief, 0.015)
  const first = (id: 'C' | 'D') =>
    inquiry
      .inquiryWorld(trial, id, 12)
      .messages.find((m) => m.from === 9 && m.parent !== null && m.kind === 'share' && m.tick >= 4)
  assert.ok(first('C')?.to.length)
  assert.deepEqual(first('C')?.to, first('D')?.to)
  assert.equal(first('C')?.signed, false)
  assert.equal(first('D')?.signed, true)
})
test('inquiries reject unread residents, unknown issues, queued actors and ended worlds without consulting private facts', () => {
  const w = demo()
  const unread = w.people.find((p) => !p.minds[0].heard)!
  assert.throws(() => inquiry.runInquiry(w, unread.id, 0), /已读/)
  assert.throws(() => inquiry.runInquiry(w, 1, 1))
  assert.throws(() => inquiry.runInquiry(advance(w), 9, 0))
  const reserved = apply(
    w,
    { role: 'resident', id: 9 },
    { type: 'move', actor: 9, move: { topic: 0, talk: 'silent' } },
  )
  assert.throws(() => inquiry.runInquiry(reserved, 9, 0), /已安排/)
  const last = inquiry.runInquiry(advance(w, 11), 9, 0)
  for (const key of inquiry.arms)
    assert.deepEqual(
      current(inquiry.inquiryWorld(last, key, 12)).people,
      current(inquiry.inquiryWorld(last, 'A', 12)).people,
    )
  assert.throws(() => inquiry.inquiryWorld(last, 'C', 10))
})
test('the same procedure works for a new topic alongside other pending moves, and respects destroyed records', () => {
  const w = step(
    apply(
      demo(),
      { role: 'god' },
      {
        type: 'introduce',
        issue: { claim: '渡轮照开', fact: '今天放行', truth: true, yes: '乘船', no: '坐车' },
        from: 1,
        side: -1,
        audience: 'all',
      },
    ),
  )
  const pending = apply(
    w,
    { role: 'resident', id: 2 },
    { type: 'move', actor: 2, move: { topic: 1, talk: 'auto', act: true } },
  )
  const trial = inquiry.runInquiry(pending, 9, 1)
  for (const key of inquiry.arms) {
    const branch = inquiry.inquiryWorld(trial, key, 4)
    assert.equal(branch.people[2].minds[1].act, true)
    assert.deepEqual(branch.commands.slice(0, 2), pending.commands)
  }
  assert.equal(inquiry.inquiryWorld(trial, 'B', 5).people[9].minds[1].belief, 0.985)
  const destroyed = inquiry.runInquiry(advance(createSociety({ scenario: 'erasure' }), 2), 9, 0)
  for (const key of ['B', 'C', 'D'] as const) {
    assert.equal(
      inquiry
        .inquiryWorld(destroyed, key, 3)
        .messages.find((m) => m.to.includes(9) && m.tick === 3 && m.from === -1)?.kind,
      'lost',
    )
    assert.deepEqual(
      current(inquiry.inquiryWorld(destroyed, key, 12)),
      current(inquiry.inquiryWorld(destroyed, 'B', 12)),
    )
  }
})
test('without sharing the receipt variants give identical choices even if the record changes the requester', () => {
  const w = step(createSociety({ rules: { sharing: 0, checking: 0 } }))
  const run = inquiry.runInquiry(w, 9, 0)
  for (const key of ['C', 'D'] as const)
    assert.deepEqual(inquiry.inquiryWorld(run, key, 12).timeline, inquiry.inquiryWorld(run, 'B', 12).timeline)
})

test('the flow separates offsetting choices from changed exposure and counts each identity once', () => {
  const one = (act: boolean, known = true) => ({ act, known, belief: 0.4, expectation: 0.7 })
  const first = [
    one(true),
    one(false),
    one(false, false),
    one(false),
    one(true),
    one(true),
    one(false, false),
  ]
  const second = [
    one(false),
    one(true),
    one(true),
    one(false, false),
    one(false, false),
    one(true),
    one(false, false),
  ]
  const f = inquiry.actionFlow(first, second)
  assert.deepEqual(f.switched, [0, 1])
  assert.deepEqual(f.exposure, [2, 3, 4])
  assert.equal(f.net, 0)
  assert.equal(f.more, 1)
  assert.equal(f.fewer, 1)
  assert.equal(f.exposureNet, 0)
  assert.deepEqual(f.links.flatMap((l) => l.ids).sort(), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(f.links.find((l) => l.from === 'unread' && l.to === 'yes')?.ids, [2])
  assert.throws(() => inquiry.actionFlow(first, second.slice(0, 1)))
})
test('delivery is distinct from processing, competing checks, forgotten evidence and lack of a record', () => {
  const other = apply(
    demo(),
    { role: 'resident', id: 0 },
    { type: 'move', actor: 0, move: { topic: 0, talk: 'check' } },
  )
  const run = inquiry.runInquiry(other, 9, 0)
  const arrived = inquiry.receiptAt(run, 'D', 3)
  assert.deepEqual(arrived.held, [])
  assert.deepEqual(arrived.reached, [9])
  assert.equal(arrived.first[9]?.tick, 3)
  assert.deepEqual(inquiry.receiptAt(run, 'D', 4).held, [9])
  assert.deepEqual(inquiry.receiptAt(run, 'B', 12).reached, [9])
  assert.deepEqual(inquiry.receiptAt(run, 'A', 12).reached, [])
  assert.equal(inquiry.receiptAt(run, 'C', 2).status, 'pending')
  const gone = inquiry.runInquiry(advance(createSociety({ scenario: 'erasure' }), 2), 9)
  assert.equal(inquiry.receiptAt(gone, 'D', 3).status, 'missing')
  assert.equal(inquiry.receiptAt(gone, 'D', 12).reached.length, 0)
})
test('pair inspection cannot reveal the future, handles reverse contrasts and traces only the focal return', () => {
  const run = inquiry.runInquiry(demo(), 9)
  const t3 = inquiry.compareAt(run, 'A', 'D', 3)
  assert.deepEqual(
    t3.first.map((x) => x.tick),
    [],
  )
  assert.equal(t3.flow.net, 0)
  const t12 = inquiry.compareAt(run, 'A', 'D', 12)
  assert.equal(t12.flow.net, -29)
  assert.equal(t12.flow.switched.length, 29)
  assert.equal(t12.flow.exposure.length, 0)
  assert.equal(t12.first[0]?.tick, 4)
  assert.equal(t12.first[0]?.id, 9)
  assert.equal(inquiry.receiptAt(run, 'D', 12).held.length, 27)
  const oral = inquiry.receiptAt(run, 'C', 12)
  assert.ok(oral.reached.length > 1)
  assert.ok(oral.held.every((id) => id === 9))
  assert.equal(inquiry.compareAt(run, 'D', 'A', 12).flow.net, 29)
  assert.throws(() => inquiry.compareAt(run, 'A', 'A', 12))
})
