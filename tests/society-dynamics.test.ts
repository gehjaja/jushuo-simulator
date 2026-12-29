import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, createSociety, apply, step } from '../src/society/engine.ts'
import { decide, viewOf } from '../src/society/cognition.ts'
import { current } from '../src/society/metrics.ts'
import { provenance } from '../src/society/messages.ts'
import type { Policy } from '../src/society/types.ts'
test('the action gap can emerge and disappear with identical weak reports', () => {
  const w = createSociety({ seed: 42 })
  const unpressured = apply(w, { role: 'god' }, { type: 'rules', patch: { pressure: 0 } })
  const a = step(w),
    b = step(unpressured)
  assert.deepEqual(
    a.people.map((p) => p.minds[0].belief),
    b.people.map((p) => p.minds[0].belief),
  )
  assert.equal(current(a).doubtingAction, 29)
  assert.equal(a.people[0].minds[0].expectation, 0.5)
  const next = step(a)
  assert.equal(current(next).doubtingAction, 30)
  assert.ok(next.people[0].minds[0].peerCount > 0)
  assert.equal(current(b).doubtingAction, 0)
  assert.equal(current(a).truth, false)
  assert.equal(current(a).wrongMajority, 29)
  assert.equal(current(next).wrongMajority, 30)
})
test('the naive listener can be convinced by five relays while the ledger still has one source', () => {
  const run = (countVoices: boolean) => {
    let w = createSociety({
      seed: 19,
      population: 8,
      density: 1,
      rules: { sharing: 0, countVoices } as Partial<Policy>,
    })
    for (const id of [1, 2, 3, 4, 5])
      w = apply(
        w,
        { role: 'resident', id },
        { type: 'move', actor: id, move: { topic: 0, talk: 'relay', message: 0, to: 6 } },
      )
    return advance(w, 2)
  }
  const naive = run(true),
    aware = run(false)
  assert.deepEqual(provenance(naive, 6, 0), provenance(aware, 6, 0))
  assert.equal(provenance(naive, 6, 0).origins, 1)
  const a = naive.people[6].minds[0],
    b = aware.people[6].minds[0]
  assert.equal(a.sources, b.sources)
  assert.equal(a.assumed, 6)
  assert.equal(b.assumed, 1)
  assert.ok(a.belief > 0.65 && b.belief < 0.5)
})
test('attendance is a persistent commitment and a quorum changes the factual register', () => {
  const w = createSociety({
    scenario: 'party',
    population: 10,
    density: 1,
    rules: { sharing: 0, open: true },
  })
  assert.ok(w.people.every((p) => p.minds[0].desire > 0.65))
  const empty = advance(w)
  assert.equal(current(empty).acting, 0)
  let intervention = w
  for (const actor of [0, 1, 2])
    intervention = apply(
      intervention,
      { role: 'resident', id: actor },
      { type: 'move', actor, move: { topic: 0, act: true, talk: 'silent' } },
    )
  const formed = step(intervention)
  assert.equal(current(formed).truth, true)
  assert.equal(formed.people[3].inbox.at(-1)?.side, 1)
  const later = advance(formed)
  assert.ok(current(later).acting >= 3)
  assert.ok(later.people[0].minds[0].act)
  assert.equal(current(empty).truth, false)
})
test('expired proof about a transient fact cannot refute a later report', () => {
  const w = createSociety({ scenario: 'utopia', rules: { open: true } })
  const me = w.people[2]
  me.memory = me.inbox.filter((m) => m.signed)
  me.inbox = [{ ...me.inbox[0], id: 5, tick: 4, side: 1 }]
  const { beliefs, inbox } = viewOf(me, w.rules, 5, 2)
  const x = decide(inbox, beliefs)
  assert.ok(!x.reviews.some((r) => r.proof !== undefined))
  assert.notEqual(x.minds[0].belief, 0.015)
  const scarce = apply(w, { role: 'god' }, { type: 'rules', patch: { resources: 0.25 } })
  assert.equal(scarce.issues[0].truth, true)
  assert.ok(current(step(scarce)).stock < 0)
  assert.equal(w.issues[0].truth, false)
})
test('the two language districts begin close and can develop divergent meanings through use', () => {
  const w = createSociety({ scenario: 'babel', seed: 42 })
  const end = advance(w)
  assert.ok(current(end).meaningGap > current(w).meaningGap + 0.1)
  const me = w.people[0]
  const run = (act: boolean) => {
    me.signals = me.contacts.map((c) => ({ from: c.id, term: Number(act), topic: 0, act }))
    const { inbox, beliefs } = viewOf(me, w.rules, 1, 0)
    return decide(inbox, beliefs).minds[0].term!
  }
  assert.ok(run(true) > run(false) + 0.1)
})
test('a witness has unique evidence, a liar has exceptional initial status and a resource-rich world can still disagree', () => {
  const witness = createSociety({ scenario: 'witness', firstSpeaker: 3 })
  assert.deepEqual(
    witness.people.filter((p) => p.inbox.some((m) => m.signed)).map((p) => p.id),
    [3],
  )
  const liar = createSociety({ scenario: 'liar', firstSpeaker: 6 })
  assert.ok(liar.people.every((p) => p.id === 6 || p.contacts.some((c) => c.id === 6 && c.trust === 0.99)))
  const utopia = advance(createSociety({ scenario: 'utopia' }))
  assert.ok(utopia.timeline.every((f) => f.stock >= 0))
  assert.ok(utopia.events.some((e) => e.kind === '敌对'))
})
test('a registration is retained until the resident chooses to withdraw even before quorum', () => {
  const w = createSociety({ scenario: 'party', rules: { sharing: 0 } })
  const applied = apply(
    w,
    { role: 'resident', id: 0 },
    { type: 'move', actor: 0, move: { topic: 0, act: true, talk: 'silent' } },
  )
  assert.equal(advance(applied, 2).people[0].minds[0].act, true)
})
test('without new usage a dialect is not forced to diverge by district label alone', () => {
  const w = createSociety({ scenario: 'babel', density: 0 })
  const me = w.people[0]
  me.inbox = []
  const { inbox, beliefs } = viewOf(me, w.rules, 1, 3)
  assert.equal(decide(inbox, beliefs).minds[0].term, me.minds[0].term)
})
test('switching off automatic sharing does not disable personal checks', () => {
  const run = (checking: number) => advance(createSociety({ rules: { checking, sharing: 0 } }), 5)
  const curious = run(1),
    quiet = run(0)
  assert.equal(quiet.messages.length, 1)
  assert.ok(curious.messages.slice(1).length > 10)
  assert.ok(curious.messages.slice(1).every((m) => m.kind === 'check'))
  assert.ok(current(curious).doubtingAction < current(quiet).doubtingAction)
})
