import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { advance, apply, createSociety, step } from '../src/society/engine.ts'
import { exampleInquiry } from '../src/society/inquiry-record.ts'
import { inquiryWorld, receiptAt, runInquiry } from '../src/society/inquiry.ts'
import { current } from '../src/society/metrics.ts'
import {
  deliveryPath,
  highlightReceipt,
  impactOf,
  messageImpacts,
  relatedDeliveries,
} from '../src/society/influence.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
const { start, view } = exampleInquiry()
const run = runInquiry(start, view.actor)
const final = inquiryWorld(run, 'D', 12)
const edge = { message: receiptAt(run, 'D', 12).first[14]!.message, to: 14 }

test('follow the exact copy to Wang, then choose a sibling or the copy he sent on', () => {
  const hops = deliveryPath(final, edge)
  assert.deepEqual(
    hops.map((d) => [final.messages[d.message].from, d.to]),
    [
      [-1, 9],
      [9, 20],
      [20, 14],
    ],
  )
  assert.deepEqual(
    hops.map((d) => final.messages[d.message].tick),
    [3, 4, 5],
  )
  const { parallel, forward } = relatedDeliveries(final, edge)
  assert.deepEqual(
    parallel.map((d) => d.to),
    [25],
  )
  assert.ok(forward.length)
  for (const child of forward) {
    assert.equal(final.messages[child.message].from, 14)
    assert.equal(final.messages[child.message].parent, edge.message)
    assert.deepEqual(deliveryPath(final, child).slice(0, -1), hops)
  }
  assert.throws(() => impactOf(final, { message: edge.message, to: 1 }))
})
test('a single signed message changed a decision at reading time, not at delivery', () => {
  const copy = serialize(final)
  const delivered = inquiryWorld(run, 'D', 5)
  const pending = impactOf(delivered, edge)
  assert.equal(pending.status, 'pending')
  assert.ok(!('after' in pending) && !('without' in pending))
  assert.equal(relatedDeliveries(delivered, edge).forward.length, 0)
  const effect = impactOf(final, edge)
  assert.equal(effect.status, 'tested')
  assert.equal(effect.kind, 'action')
  assert.equal(effect.before?.act, true)
  assert.equal(effect.before?.belief, 0.4667)
  assert.equal(effect.after.act, false)
  assert.equal(effect.after.belief, 0.015)
  assert.equal(effect.without.act, true)
  assert.equal(effect.without.belief, 0.4571)
  assert.deepEqual(effect, impactOf(inquiryWorld(run, 'D', 6), edge))
  assert.deepEqual(effect, impactOf(restore(serialize(final, true)), edge))
  assert.equal(serialize(final), copy)
})
test('two simultaneous copies can precede a switch without either one being necessary', () => {
  const receipt = receiptAt(run, 'D', 12).first[11]!
  const x = impactOf(final, { message: receipt.message, to: 11 })
  assert.equal(x.status, 'tested')
  assert.notEqual(x.before?.act, x.after.act)
  assert.equal(x.after.act, x.without.act)
  assert.notEqual(x.kind, 'action')
  assert.ok(x.concurrent > 0)
  const oral = impactOf(inquiryWorld(run, 'C', 12), {
    message: receiptAt(run, 'C', 12).first[4]!.message,
    to: 4,
  })
  assert.equal(oral.status, 'tested')
  assert.equal(oral.kind, 'belief')
  assert.equal(oral.after.act, oral.without.act)
})
test('one broadcast can change just one decision, with no foreknowledge or self delivery', () => {
  const copy = final.messages.find((m) => m.signed && m.from === 10 && m.tick === 5 && m.to.includes(11))!
  const before = messageImpacts(inquiryWorld(run, 'D', 5), copy.id)
  assert.equal(before.size, 3)
  assert.ok([...before.values()].every((v) => v.status === 'pending'))
  const results = messageImpacts(final, copy.id)
  assert.deepEqual(
    [...results].flatMap(([to, x]) => (x.status === 'tested' && x.kind === 'action' ? [to] : [])),
    [3],
  )
  for (const [to, result] of results) assert.deepEqual(result, impactOf(final, { message: copy.id, to }))
  const initial = messageImpacts(start, 0)
  assert.ok(!initial.has(start.messages[0].from))
  assert.equal(initial.size, start.messages[0].to.length - 1)
})
test('first exposure is not a switch, and a repeated rumor can shift belief without changing a choice', () => {
  const first = impactOf(start, { message: 0, to: 9 })
  assert.equal(first.status, 'tested')
  assert.equal(first.kind, 'exposure')
  assert.equal(first.without.known, false)
  assert.equal(first.before?.known, false)
  const second = impactOf(start, { message: 1, to: 9 })
  assert.equal(second.status, 'tested')
  assert.equal(second.kind, 'belief')
  assert.equal(second.after.belief, 0.423)
  assert.equal(second.without.belief, 0.3807)
  assert.deepEqual(highlightReceipt(start, 0, 9), { message: 1, to: 9 })
  assert.deepEqual(highlightReceipt(final, 0, 14), edge)
})
test('manual decisions stay manual and a deleted original cannot be resurrected', () => {
  const w = advance(createSociety({ scenario: 'morning', seed: 42 }), 1)
  const candidate = w.messages.find((m) => m.tick === 1 && m.to.length)!
  const id = candidate.to[0]
  const world = step(
    apply(
      w,
      { role: 'resident', id },
      { type: 'move', actor: id, move: { topic: 0, talk: 'silent', act: true } },
    ),
  )
  assert.equal(impactOf(world, { message: candidate.id, to: id }).status, 'manual')
  const past = apply(world, { role: 'god' }, { type: 'erase', topic: 0 })
  assert.equal(impactOf(past, { message: candidate.id, to: id }).status, 'erased')
  assert.ok(!deliveryPath(past, { message: candidate.id, to: id }).some((d) => d.message === 0))
  assert.equal(highlightReceipt(past, 0, id, 0), null)
})
test('every actual assessment matches the stored decision across scenarios', () => {
  for (const scenario of ['morning', 'party', 'utopia', 'babel'] as const) {
    const world = advance(createSociety({ scenario, seed: 88 }), 6)
    for (const p of world.people.slice(0, 8)) {
      const selected = highlightReceipt(world, 0, p.id)
      if (!selected) continue
      const when = world.messages[selected.message].tick + 1
      const result = impactOf(world, selected)
      if (result.status !== 'tested') continue
      assert.deepEqual(
        result.after,
        world.timeline.find((f) => f.tick === when && f.topic === 0)!.people[selected.to],
      )
      assert.ok(when <= current(world).tick)
    }
  }
})
test('removing an item from a full memory never reinstates dropped evidence or erases other exposures', () => {
  const w = createSociety({ scenario: 'morning', audience: 'all', rules: { capacity: 1, open: true } })
  const read = step(w)
  const last = w.messages.at(-1)!
  assert.equal(last.kind, 'public')
  assert.equal(impactOf(read, { message: 0, to: 1 }).status, 'forgotten')
  const x = impactOf(read, { message: last.id, to: 1 })
  assert.equal(x.status, 'tested')
  assert.equal(x.without.known, true)
  assert.equal(x.without.belief, 0.5)
  assert.notEqual(x.kind, 'exposure')
})
test('the receiver has a separate copy of the same document even if the selected one is hidden', () => {
  const message = receiptAt(run, 'D', 12).first[11]!.message
  const x = impactOf(final, { message, to: 11 })
  assert.equal(x.status, 'tested')
  assert.deepEqual(x.otherCarriers, [10])
  assert.match(x.reason, /已核对记录/)
})
