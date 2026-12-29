import assert from 'node:assert/strict'
import test from 'node:test'
import { createSociety, apply, step, advance } from '../src/society/engine.ts'
import { residentView } from '../src/society/access.ts'
import { viewOf } from '../src/society/cognition.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
const god = { role: 'god' } as const
const testIssue = {
  claim: '校车暂时改道',
  truth: true,
  fact: '绝密线路记录',
  yes: '提前出门',
  no: '照常乘车',
}
const control = () =>
  createSociety({ population: 10, seed: 10, density: 0.86, rules: { sharing: 0, checking: 0 } })
const experiment = () =>
  apply(control(), god, { type: 'introduce', from: 0, side: 1, audience: 'neighbors', issue: testIssue })
const listener = { role: 'resident', id: 6 } as const
test('unaddressed topics leave no prompt, choice, peer signal or ability to check a hidden file', () => {
  const w = experiment()
  const base = control()
  const local = residentView(w, 6)
  assert.deepEqual(local, residentView(base, 6))
  assert.deepEqual(viewOf(w.people[6], w.rules, 1, 123), viewOf(base.people[6], base.rules, 1, 123))
  assert.doesNotMatch(JSON.stringify(w.people[6]), /改道|提前出门|乘车|绝密/)
  assert.throws(() => apply(w, listener, { type: 'move', actor: 6, move: { topic: 1, talk: 'check' } }))
  assert.throws(() =>
    apply(w, listener, { type: 'move', actor: 6, move: { topic: 1, talk: 'silent', act: true } }),
  )
  const end = advance(w)
  assert.equal(end.people[6].minds[1].act, false)
  assert.equal(end.people[6].minds[1].heard, 0)
  assert.ok(!end.people[6].signals.some((s) => s.topic === 1))
  assert.doesNotMatch(JSON.stringify(residentView(end, 6)), /改道|提前出门|乘车|绝密/)
})
test('one delivered relay reveals only the prompt and choices, a later check can reveal the actual record', () => {
  const w = experiment()
  const sender = { role: 'resident', id: 1 } as const
  const queued = apply(w, sender, {
    type: 'move',
    actor: 1,
    move: { topic: 1, talk: 'relay', message: 1, to: 6 },
  })
  const received = step(queued)
  assert.doesNotMatch(JSON.stringify(residentView(w, 6)), /改道|绝密/)
  const view = residentView(received, 6)
  assert.equal(view.minds[1].prompt.claim, testIssue.claim)
  assert.equal(view.inbox[0].topic, 1)
  assert.doesNotMatch(JSON.stringify(view), /绝密/)
  const result = step(
    apply(received, listener, { type: 'move', actor: 6, move: { topic: 1, talk: 'check' } }),
  )
  assert.equal(residentView(result, 6).inbox[0].text, '绝密线路记录')
  assert.deepEqual(restore(serialize(result)), result)
})
test('a later public topic can be acted on even if an intervening topic never arrived', () => {
  const x = apply(experiment(), god, {
    type: 'introduce',
    from: 5,
    side: -1,
    audience: 'all',
    issue: { ...testIssue, claim: '咖啡店打折', yes: '去排队', no: '在家等' },
  })
  assert.deepEqual(
    residentView(x, 6).minds.map((m) => m.prompt.id),
    [0, 2],
  )
  const y = step(
    apply(x, listener, {
      type: 'move',
      actor: 6,
      move: { topic: 2, act: true, talk: 'assert', side: 1, text: '去看看', to: x.people[6].contacts[0].id },
    }),
  )
  assert.equal(y.people[6].minds[2].act, true)
  assert.equal(y.people[6].minds[1].act, false)
  assert.ok(residentView(y, 6).diary[0].text.includes('去排队'))
  assert.deepEqual(restore(serialize(advance(y), true)), advance(y))
})
