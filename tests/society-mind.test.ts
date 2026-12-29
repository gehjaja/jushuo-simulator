import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCitizens, setup, opening } from '../src/society/scenarios.ts'
import { decide, viewOf, weigh } from '../src/society/cognition.ts'
import type { Reading, Signal } from '../src/society/types.ts'

const sample = () => {
  const config = setup({ scenario: 'morning', population: 12, seed: 22, density: 1 })
  const { issues, rules } = opening(config)
  const self = makeCitizens(config, issues)[0]
  return { self, rules }
}
function letter(id: number, source: number | null = 1): Reading {
  return {
    id,
    topic: 0,
    tick: 0,
    from: id,
    source,
    hop: 1,
    kind: 'share',
    side: 1,
    text: '听说停课',
    quality: 0.55,
    signed: false,
  }
}

test('a second-hand report has one independent author even when five people relay it', () => {
  const { self } = sample()
  for (const c of self.contacts) {
    c.trust = 0.75
    c.prestige = 0.5
  }
  const score = (messages: Reading[]) => weigh(messages, self.contacts, 0.5, 1)
  const one = score([letter(1)])
  const many = score([1, 2, 3, 4, 5].map((i) => letter(i)))
  assert.equal(many.sources, 1)
  assert.equal(many.voices, 5)
  assert.equal(many.evidence, one.evidence)
  self.contacts.find((c) => c.id === 5)!.prestige = 1
  const best = score([1, 2, 3, 4, 5].map((i) => letter(i)))
  assert.equal(best.evidence, score([letter(5)]).evidence)
  assert.ok(best.evidence > one.evidence)
  const independent = score([1, 2, 3, 4, 5].map((i) => letter(i, i)))
  assert.equal(independent.sources, 5)
  assert.ok(independent.evidence > many.evidence)
  const anonymous = score([1, 2, 3, 4, 5].map((i) => letter(i, null)))
  assert.equal(anonymous.sources, 0)
  assert.ok(anonymous.evidence < independent.evidence)
  assert.equal(score([{ ...letter(1), side: 0, kind: 'challenge' }]).evidence, 0)
})

test('belief, perceived consensus and action stay separable, no contact can change remote facts', () => {
  const { self, rules } = sample()
  self.traits.conformity = 0.88
  const signals = (act: boolean): Signal[] =>
    self.contacts.map((c) => ({ topic: 0, from: c.id, act, term: null }))
  self.inbox = [letter(1)]
  function run(act: boolean) {
    self.signals = signals(act)
    const { inbox, beliefs } = viewOf(self, { ...rules, pressure: 1 }, 1, 129)
    return decide(inbox, beliefs).minds[0]
  }
  const no = run(false),
    yes = run(true)
  assert.equal(no.belief, yes.belief)
  assert.ok(yes.belief < 0.5)
  assert.ok(yes.expectation > 0.7 && no.expectation < 0.3)
  assert.equal(yes.act, true)
  assert.equal(no.act, false)
  assert.ok(yes.reason.length > 0)
})

test('decision inputs are immutable local projections and ignore injected private fields', () => {
  const { self, rules } = sample()
  self.inbox = [letter(1)]
  const a = viewOf(self, rules, 1, 7)
  const poison = { objective: '不能泄漏', others: '不能泄漏' }
  Object.assign(self, poison)
  Object.assign(self.minds[0], poison)
  Object.assign(self.minds[0].prompt, poison)
  Object.assign(self.inbox[0], poison)
  Object.assign(self.contacts[0], poison)
  Object.assign(rules, poison)
  const b = viewOf(self, rules, 1, 7)
  assert.deepEqual(a, b)
  assert.doesNotMatch(JSON.stringify(b), /不能泄漏|objective|others|registry|truth/iu)
  assert.throws(() => {
    b.inbox[0].text = '伪造'
  })
  assert.throws(() => {
    b.beliefs.contacts[0].trust = 0
  })
  assert.equal(decide.length, 2)
  assert.deepEqual(decide(a.inbox, a.beliefs), decide(b.inbox, b.beliefs))
  assert.equal(self.inbox[0].text, '听说停课')
})

test('limited memory evicts earlier evidence without deleting the outside message ledger', () => {
  const { self, rules } = sample()
  self.inbox = [1, 2, 3, 4].map((i) => letter(i, i))
  const x = viewOf(self, { ...rules, capacity: 2 }, 1, 9)
  const out = decide(x.inbox, x.beliefs)
  assert.equal(out.memory.length, 2)
  assert.deepEqual(
    out.memory.map((m) => m.id),
    [3, 4],
  )
  assert.equal(out.minds[0].sources, 2)
  assert.equal(out.reviews.length, 4)
  assert.equal(self.inbox.length, 4)
})
test('reading a copy of my own announcement does not make me count myself as somebody else', () => {
  const { self, rules } = sample()
  self.inbox = [{ ...letter(self.id, self.id), kind: 'claim', hop: 0 }]
  const { inbox, beliefs } = viewOf(self, rules, 1, 42)
  const m = decide(inbox, beliefs).minds[0]
  assert.equal(m.heard, 1)
  assert.equal(m.peerCount, 0)
  assert.equal(m.expectation, 0.5)
  assert.ok(m.belief < 0.5)
})
