import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCitizens, opening, setup } from '../src/society/scenarios.ts'
import { adapt, organize } from '../src/society/social.ts'
import { decide, viewOf } from '../src/society/cognition.ts'
import type { Reading } from '../src/society/types.ts'

const sample = () => {
  const cfg = setup({ seed: 15, population: 6, density: 1, scenario: 'liar' })
  const { issues, rules } = opening(cfg)
  return { people: makeCitizens(cfg, issues), rules }
}
const lie: Reading = {
  id: 0,
  from: 0,
  source: 0,
  hop: 0,
  side: 1,
  topic: 0,
  tick: 0,
  kind: 'claim',
  quality: 0.94,
  text: '补贴已取消',
  signed: false,
}
const record: Reading = {
  ...lie,
  id: 1,
  from: -1,
  source: -1,
  side: -1,
  kind: 'public',
  quality: 1,
  text: '申请仍然开放',
  signed: true,
}
test('betrayal requires a received check and the same rumor is only penalized once', () => {
  const { people, rules } = sample()
  const me = people[1]
  me.inbox = [lie]
  function adaptMe(tick: number) {
    const { inbox, beliefs } = viewOf(me, rules, tick, 10)
    const result = decide(inbox, beliefs)
    const update = adapt(inbox, beliefs, result)
    Object.assign(me, result, update, { inbox: [] })
    return { events: update.events, trust: update.contacts.find((c) => c.id === 0)!.trust }
  }
  const before = adaptMe(1)
  assert.equal(before.trust, 0.99)
  me.inbox = [record]
  const after = adaptMe(2)
  assert.ok(after.trust < before.trust - 0.3)
  assert.ok(after.events.some((e) => e.kind === '背叛' && e.other === 0 && e.actor === 1))
  me.inbox = [{ ...record, id: 2 }]
  const repeat = adaptMe(3)
  assert.equal(repeat.trust, after.trust)
  assert.ok(!repeat.events.some((e) => e.kind === '背叛'))
})
test('mutual consent is required for a group, a lost bridge splits it and a returning bridge merges it', () => {
  const { people } = sample()
  const none = organize(people, [], 1, 0)
  assert.deepEqual(none.groups, [])
  for (const p of people) p.endorse = [(p.id + 1) % 6]
  assert.deepEqual(organize(people, [], 1, 1).groups, [])
  const bridge = (on: boolean) => {
    for (const p of people)
      p.endorse = people
        .filter((o) => p.id !== o.id && (p.id < 3 === o.id < 3 || (on && p.id + o.id === 5)))
        .map((o) => o.id)
  }
  bridge(true)
  people[1].delegate = people[3].delegate = people[4].delegate = 5
  const whole = organize(people, [], 1, 1)
  assert.equal(whole.groups.length, 1)
  assert.equal(whole.groups[0].leader, 5)
  assert.deepEqual(whole.groups[0].members, [0, 1, 2, 3, 4, 5])
  bridge(false)
  const split = organize(people, whole.groups, whole.nextGroup, 2)
  assert.equal(split.groups.length, 2)
  assert.equal(split.groups[0].id, whole.groups[0].id)
  assert.equal(split.groups[1].created, 2)
  assert.ok(split.events.some((e) => e.kind === '分裂'))
  bridge(true)
  const merge = organize(people, split.groups, split.nextGroup, 3)
  assert.deepEqual(merge.groups, whole.groups)
  assert.ok(merge.events.some((e) => e.kind === '合并'))
  for (const p of people) p.endorse = []
  const gone = organize(people, merge.groups, merge.nextGroup, 4)
  assert.ok(gone.events.some((e) => e.kind === '解散'))
  assert.equal(gone.groups.length, 0)
})
test('observable actions shift ties, allies earn endorsements and excluded peers lose them', () => {
  const { people, rules } = sample()
  const me = people[1]
  const friend = me.contacts[0],
    foe = me.contacts[1]
  Object.assign(friend, { trust: 0.82, affinity: 1, interest: me.interest })
  Object.assign(foe, { trust: 0.144, affinity: 0, allied: true })
  me.signals = [
    { topic: 0, from: friend.id, act: true, term: null },
    { topic: 0, from: foe.id, act: false, term: null },
  ]
  const { inbox, beliefs } = viewOf(me, rules, 1, 3)
  const local = decide(inbox, beliefs)
  local.minds[0].act = true
  const x = adapt(inbox, beliefs, local)
  assert.ok(x.contacts[0].trust > friend.trust && x.contacts[0].allied)
  assert.ok(x.endorse.includes(friend.id))
  assert.ok(x.contacts[1].excluded && !x.contacts[1].allied && !x.endorse.includes(foe.id))
  assert.ok(x.events.some((e) => e.kind === '排斥'))
  assert.equal(foe.excluded, false)
})
test('a strict majority of members can block an admission, a personal refusal alone cannot', () => {
  const { people, rules } = sample()
  for (const p of people.slice(0, 3)) p.endorse = [0, 1, 2].filter((i) => i !== p.id)
  const edge = (i: number) => people[i].contacts.find((c) => c.id === 3)!
  edge(0).excluded = true
  const none = organize(people, [], 1, 1)
  assert.deepEqual(none.groups[0].barred, [])
  edge(1).excluded = true
  const ban = organize(people, none.groups, none.nextGroup, 2)
  assert.deepEqual(ban.groups[0].barred, [3])
  assert.ok(ban.events.some((e) => e.kind === '集体排斥' && e.other === 3))
  const me = people[2]
  for (const c of me.contacts) {
    c.trust = 0.12
    c.affinity = 0.02
  }
  Object.assign(edge(2), { trust: 0.96, affinity: 1, interest: me.interest })
  const votes = () => {
    const { inbox, beliefs } = viewOf(me, rules, 3, 8)
    return adapt(inbox, beliefs, decide(inbox, beliefs))
  }
  assert.ok(votes().endorse.includes(3))
  me.barred = ban.groups[0].barred
  assert.ok(!votes().endorse.includes(3))
  assert.ok(!votes().contacts.find((c) => c.id === 3)?.excluded)
  edge(0).excluded = false
  const readmit = organize(people, ban.groups, ban.nextGroup, 3)
  assert.deepEqual(readmit.groups[0].barred, [])
  assert.ok(readmit.events.some((e) => e.kind === '解除排斥' && e.other === 3))
})
