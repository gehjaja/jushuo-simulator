import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { advance, apply, createSociety, step } from '../src/society/engine.ts'
import { residentView } from '../src/society/access.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
import type { PlayerMove, Society } from '../src/society/types.ts'

const start = (sharing = 0) =>
  step(createSociety({ population: 10, seed: 10, density: 1, rules: { checking: 0, sharing } }))
const move = (w: Society, actor: number, m: PlayerMove) =>
  apply(w, { role: 'resident', id: actor }, { type: 'move', actor, move: m })
function ask(w: Society, transfer?: 'private' | 'oral') {
  return step(move(w, 1, { topic: 0, talk: 'check', ...(transfer ? { transfer } : {}) }))
}
test('only the requester can read a private receipt, even after replay and automatic sharing', () => {
  const w = ask(start(1), 'private')
  const receipt = w.messages.at(-1)!
  assert.equal(receipt.signed, true)
  assert.deepEqual(receipt.to, [1])
  assert.equal(residentView(w, 1).inbox.at(-1)?.transfer, 'private')
  assert.ok(!JSON.stringify(residentView(w, 2)).includes('private'))
  assert.deepEqual(restore(serialize(w)), w)
  const end = advance(restore(serialize(w, true)))
  assert.equal(end.messages.filter((m) => m.root === receipt.id).length, 1)
  assert.equal(step(w).people[1].minds[0].belief, 0.015)
  for (const talk of ['relay', 'challenge'] as const)
    assert.throws(() => move(w, 1, { topic: 0, talk, to: 2, message: receipt.id }), /仅本人/)
})
test('oral transfer keeps the claim and provenance but cannot authenticate a second or third reader', () => {
  const w = ask(start(), 'oral')
  const receipt = w.messages.at(-1)!
  const next = step(move(w, 1, { topic: 0, talk: 'relay', message: receipt.id, to: 2 }))
  const spoken = next.messages.at(-1)!
  assert.equal(spoken.kind, 'share')
  assert.equal(spoken.text, receipt.text)
  assert.equal(spoken.source, -1)
  assert.equal(spoken.root, receipt.id)
  assert.equal(spoken.signed, false)
  assert.equal(spoken.transfer, undefined)
  assert.equal(residentView(next, 2).inbox.at(-1)?.signed, false)
  const forwarded = step(move(next, 2, { topic: 0, talk: 'relay', message: spoken.id, to: 3 }))
  assert.equal(forwarded.messages.at(-1)?.signed, false)
  assert.equal(forwarded.messages.at(-1)?.root, receipt.id)
  assert.notEqual(forwarded.people[2].minds[0].belief, 0.015)
  assert.ok(forwarded.reviews.every((r) => r.proof !== spoken.id))
  assert.deepEqual(restore(serialize(forwarded, true)), forwarded)
})
test('legacy checks still travel signed and receipt options cannot be forged on other moves', () => {
  const w = ask(start())
  const receipt = w.messages.at(-1)!
  assert.ok(!('transfer' in receipt))
  const next = step(move(w, 1, { topic: 0, talk: 'relay', message: receipt.id, to: 2 }))
  assert.equal(next.messages.at(-1)?.signed, true)
  assert.equal(step(next).people[2].minds[0].belief, 0.015)
  assert.throws(() => move(w, 1, { topic: 0, talk: 'relay', message: receipt.id, to: 2, transfer: 'oral' }))
  for (const transfer of ['signed', '', true, null, {}, 'private '])
    assert.throws(() => move(w, 1, { topic: 0, talk: 'check', transfer } as PlayerMove))
})
test('receipts have no power when the archive has been erased, independent of transfer choice', () => {
  const gone = apply(start(), { role: 'god' }, { type: 'erase', topic: 0 })
  const w = ask(gone, 'oral')
  const note = w.messages.at(-1)!
  assert.equal(note.kind, 'lost')
  assert.equal(note.signed, false)
  assert.equal(note.transfer, undefined)
  assert.deepEqual(advance(w).timeline, advance(ask(gone, 'private')).timeline)
})
