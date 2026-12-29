import assert from 'node:assert/strict'
import test from 'node:test'
import { createSociety, advance, step, apply } from '../src/society/engine.ts'
import { residentView } from '../src/society/access.ts'
import { trace, provenance } from '../src/society/messages.ts'
import { current, outcome } from '../src/society/metrics.ts'
import { sceneIds } from '../src/society/scenarios.ts'
import type { Operation, PlayerMove, Society } from '../src/society/types.ts'
const god = { role: 'god' } as const
const player = (world: Society, id: number, move: PlayerMove) =>
  apply(world, { role: 'resident', id }, { type: 'move', actor: id, move })
const sample = () =>
  createSociety({ population: 8, density: 1, seed: 19, rules: { sharing: 0, checking: 0 } })
test('same seed, immutable world and synchronous next-tick deliveries', () => {
  const before = sample()
  const orig = structuredClone(before)
  assert.equal(before.messages.length, 1)
  assert.equal(before.people[0].memory.length, 0)
  const queued = player(before, 2, { topic: 0, talk: 'relay', message: 0, to: 3, act: false })
  assert.equal(queued.people[3].inbox.length, 1)
  const next = step(queued)
  assert.equal(next.people[3].minds[0].heard, 1)
  assert.equal(next.people[3].inbox[0].from, 2)
  assert.equal(next.people[3].memory[0].id, 0)
  assert.equal(next.people[2].minds[0].act, false)
  assert.equal(next.people[3].inbox[0].signed, false)
  assert.deepEqual(next.pending, {})
  assert.equal(step(next).people[3].minds[0].heard, 2)
  assert.deepEqual(next, step(queued))
  assert.deepEqual(before, orig)
  assert.deepEqual(advance(sample(), 4), advance(before, 4))
  assert.throws(() => advance(next, 0))
  const end = advance(before, 12)
  assert.equal(end.timeline.length, 13)
  assert.throws(() => step(end))
})
test('a rumor heard through five friends resolves to one origin, persists through challenge and check', () => {
  let w = sample()
  for (const id of [1, 2, 3, 4, 5]) w = player(w, id, { topic: 0, talk: 'relay', message: 0, to: 6 })
  w = step(w)
  const count = provenance(w, 6, 0)
  assert.equal(count.senders, 6)
  assert.equal(count.origins, 1)
  assert.equal(count.largestEcho, 6)
  assert.equal(count.receipts, 6)
  const message = w.people[6].inbox[0]
  w = step(player(w, 6, { topic: 0, talk: 'challenge', message: message.id, to: 7 }))
  const challenge = w.people[7].inbox[0]
  assert.equal(challenge.kind, 'challenge')
  const history = trace(w, challenge.id)
  assert.deepEqual(
    history.path.map((m) => m.id),
    [0, message.id, challenge.id],
  )
  assert.equal(history.path.at(-1)?.hop, 2)
  assert.ok(history.reviews.every((q) => q.credibility >= 0 && q.credibility <= 1))
  w = step(player(w, 6, { topic: 0, talk: 'check', message: message.id }))
  const proof = w.people[6].inbox[0]
  assert.equal(w.messages[proof.id].reference, message.id)
  assert.equal(proof.signed, true)
  assert.equal(proof.side, -1)
  w = step(w)
  assert.ok(
    trace(w, message.id).reviews.some((r) => r.actor === 6 && r.proof === proof.id && r.reaction === '证伪'),
  )
  assert.equal(w.people[6].minds[0].belief, 0.015)
  assert.equal(provenance(w, 6, 0).origins, 2)
  assert.equal(w.people[6].minds[0].sources, 2)
})
test('a resident sees only personal messages, contacts and actions and cannot forge a receipt or read the registry', () => {
  const w = sample()
  const before = residentView(w, 3)
  const copy = structuredClone(w)
  copy.issues[0].truth = !copy.issues[0].truth
  copy.issues[0].fact = '绝密'
  copy.people[2].minds[0].belief = 0.999
  copy.people[2].role = '绝密'
  copy.messages[0].origin = 333
  copy.messages[0].text = '绝密'
  copy.rules.open = true
  assert.deepEqual(residentView(copy, 3), before)
  assert.doesNotMatch(
    JSON.stringify(before),
    /绝密|truth|fact|origin|timeline|commands|seed|entropy|reviews|issues|people|qualityScore/,
  )
  const testMove: Operation = { type: 'move', actor: 2, move: { topic: 0, talk: 'silent' } }
  assert.throws(() => apply(w, { role: 'observer' }, testMove))
  assert.throws(() => apply(w, { role: 'resident', id: 3 }, testMove))
  assert.throws(() => apply(w, god, testMove))
  assert.throws(() => apply(w, { role: 'resident', id: 2 }, { type: 'publish', topic: 0 }))
  assert.throws(() => player(w, 3, { topic: 0, talk: 'relay', to: 2, message: 900 }))
  assert.throws(() => player(w, 3, { topic: 0, talk: 'relay', to: 2, message: 0, text: '冒充' }))
  assert.throws(() =>
    player(w, 3, { topic: 0, talk: 'assert', to: 2, side: 1, text: '伪造', signed: true } as PlayerMove),
  )
  assert.throws(() => player(w, 3, { topic: 0, talk: 'assert', to: 3, side: 1, text: '自言自语' }))
  const queued = player(w, 3, { topic: 0, talk: 'assert', to: 2, side: 1, text: '自己说的话' })
  assert.throws(() => player(queued, 3, { topic: 0, talk: 'silent' }))
  assert.equal(residentView(queued, 3).pending?.text, '自己说的话')
  const x = step(queued)
  const received = residentView(x, 2).inbox
  assert.equal(received[0].text, '自己说的话')
  assert.equal(received[0].signed, false)
  assert.equal(residentView(x, 4).inbox.length, 0)
})
test('interventions validate and scope a new topic and do not confer hidden facts on non-recipients', () => {
  const w = createSociety({ density: 0.2, population: 20 })
  const op: Operation = {
    type: 'introduce',
    issue: { claim: '南桥封路', truth: true, fact: '检测记录', yes: '绕路', no: '直走' },
    side: -1,
    from: 2,
    audience: 'neighbors',
  }
  const x = apply(w, god, op)
  assert.equal(x.issues.length, 2)
  assert.equal(x.messages.at(-1)?.side, -1)
  const stranger = x.people.find((p) => p.id !== 2 && !x.people[2].contacts.some((c) => c.id === p.id))!
  assert.ok(stranger)
  assert.equal(stranger.inbox.filter((l) => l.topic === 1).length, 0)
  assert.equal(stranger.minds[1].belief, 0.5)
  assert.doesNotMatch(JSON.stringify(residentView(x, stranger.id)), /检测记录/)
  assert.equal(current(x, 1).know, 0)
  const announced = apply(x, god, { type: 'publish', topic: 1 })
  const y = step(announced)
  assert.equal(current(y, 1).know, 20)
  assert.ok(y.people.every((p) => p.minds[1].belief === 0.985))
  assert.throws(() => apply(x, god, { type: 'rules', patch: { pressure: 2 } }))
  assert.throws(() => apply(x, god, { type: 'publish', topic: 242 }))
  assert.throws(() =>
    apply(x, god, {
      type: 'introduce',
      ...{ issue: { ...op.issue, claim: '' }, side: 1, from: 0, audience: 'all' },
    }),
  )
  assert.throws(() => apply(x, god, { type: 'inject' } as unknown as Operation))
  assert.throws(() => apply(x, { role: 'observer' }, { type: 'rules', patch: { pressure: 0 } }))
  assert.deepEqual(w.issues.length, 1)
})
test('erasure revokes evidence, keeps fallible recollections and cannot be reversed by a later check', () => {
  let w = createSociety({ scenario: 'erasure', rules: { sharing: 0, open: true } })
  assert.ok(w.people[0].inbox.some((m) => m.signed))
  const before = advance(w, 2)
  w = step(before)
  assert.ok(before.issues[0].onFile)
  assert.equal(w.issues[0].onFile, false)
  assert.equal(w.issues[0].erased, 3)
  assert.equal(w.messages[0].kind, 'lost')
  assert.equal(w.messages[0].origin, null)
  assert.doesNotMatch(w.messages[0].text, /礼堂/)
  assert.ok(w.people[1].memory.length)
  assert.ok(w.people.every((p) => p.memory.every((m) => !m.signed && m.source === null)))
  assert.throws(() => apply(w, god, { type: 'publish', topic: 0 }))
  const to = w.people[1].contacts[0].id
  w = step(player(w, 1, { topic: 0, talk: 'relay', to, message: 0 }))
  assert.equal(w.people[to].inbox[0].signed, false)
  assert.equal(w.people[to].inbox[0].source, null)
  w = step(player(w, to, { topic: 0, talk: 'check' }))
  assert.equal(w.people[to].inbox[0].kind, 'lost')
  assert.ok(!w.messages.some((m) => m.signed))
  assert.ok(!advance(w, 12).messages.some((m) => m.signed))
})
test('each scenario has a real observable, bounded statistics and consistent local membership', () => {
  for (const scenario of sceneIds) {
    const w = advance(createSociety({ scenario }), 12)
    assert.equal(w.tick, 12)
    assert.ok(outcome(w, 0).length > 2)
    for (const f of w.timeline) {
      assert.ok(f.doubtingAction <= f.acting && f.acting <= 30)
      assert.ok(f.wrongMajority >= 0 && f.wrongMajority <= 30 && Number.isFinite(f.meanTrust))
      assert.ok(f.belief >= 0 && f.belief <= 1 && f.meanTrust >= 0 && f.meanTrust <= 1)
      assert.ok(f.forgotten >= 0)
    }
    for (const p of w.people) {
      const group = w.groups.find((g) => g.members.includes(p.id))
      assert.equal(p.organization, group?.id ?? null)
      assert.deepEqual(p.roster, group?.members ?? [])
      assert.ok(p.memory.length <= w.rules.capacity)
    }
    assert.equal(new Set(w.groups.flatMap((g) => g.members)).size, w.groups.flatMap((g) => g.members).length)
  }
})
test('a queued reply cannot send forgotten content after a same-tick memory restriction', () => {
  let world = sample()
  world = apply(world, god, {
    type: 'speak',
    topic: 0,
    from: 0,
    side: -1,
    text: '再核对一下',
    audience: 'all',
  })
  world = player(step(world), 1, { topic: 0, talk: 'relay', message: 0, to: 2, act: true })
  const limited = apply(world, god, { type: 'rules', patch: { capacity: 1 } })
  assert.equal(limited.people[1].memory[0].id, 1)
  const result = step(limited)
  assert.ok(result.people[1].minds[0].act)
  assert.equal(result.messages.length, 2)
  assert.ok(result.events.some((e) => e.kind === '居民行动' && e.text.includes('已遗忘')))
  assert.ok(!result.people[1].minds[0].sent.includes(0))
  assert.ok(step(world).messages.some((m) => m.from === 1 && m.parent === 0))
})
test('each perceived majority is scored against the other residents, including an evenly split population', async () => {
  const { countFrame } = await import('../src/society/metrics.ts')
  const w = step(sample())
  for (const p of w.people) {
    const yes = p.id < 4
    p.minds[0].belief = yes ? 0.8 : 0.2
    p.minds[0].expectation = yes ? 0.4 : 0.6
  }
  assert.equal(countFrame(w, 0).wrongMajority, 0)
  for (const p of w.people) p.minds[0].expectation = 1 - p.minds[0].expectation
  assert.equal(countFrame(w, 0).wrongMajority, 8)
})
