import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, changeRules, inject, advance } from '../src/core/engine.ts'
import { campusText } from '../src/core/world.ts'

test('the campus is repeatable, yet a new seed changes the population', () => {
  const a = createWorld({ seed: 3 })
  assert.equal(a.residents.length, 30)
  assert.deepEqual(createWorld({ seed: 3 }), a)
  assert.notDeepEqual(createWorld({ seed: 0 }).residents, a.residents)
  assert.equal(new Set(a.residents.map((r) => r.name)).size, 30)
  for (const person of a.residents) {
    assert.ok(person.role && person.tags.length > 0)
    assert.deepEqual(Object.keys(person.traits).sort(), [
      'conformity',
      'emotion',
      'extraversion',
      'honesty',
      'interest',
      'memory',
      'skepticism',
    ])
    assert.ok(Object.values(person.traits).every((v) => v >= 0 && v <= 1))
    assert.deepEqual(person.inbox, [])
    assert.deepEqual(person.beliefs, {})
  }
})

test('directed contacts have exact density, no loops and independent trust', () => {
  const { residents } = createWorld({ population: 20, density: 0.5, template: 'community' })
  assert.equal(residents.length, 20)
  const edges = residents.flatMap((p) => p.relations)
  assert.equal(edges.length, 190)
  assert.deepEqual(new Set(edges.map((x) => x.kind)), new Set(['朋友', '陌生人', '敌对']))
  for (const person of residents) {
    assert.ok(!person.relations.some((e) => e.to === person.id))
    assert.equal(new Set(person.relations.map((e) => e.to)).size, person.relations.length)
    assert.ok(person.relations.every((e) => e.trust >= 0 && e.trust <= 1))
  }
  assert.ok(
    residents.some((r) => r.relations.some((e) => !residents[e.to].relations.some((rev) => rev.to === r.id))),
  )
  assert.equal(createWorld({ population: 7, density: 1 }).residents.flatMap((r) => r.relations).length, 42)
})

test('invalid worlds, rules, sources, and times fail at the engine boundary', () => {
  for (const bad of [
    { population: 1 },
    { density: -1 },
    { duration: 0 },
    { seed: NaN },
    { startTime: '25:00' },
    { minutesPerTick: 0.1 },
  ]) {
    assert.throws(() => createWorld(bad))
  }
  const world = createWorld()
  assert.throws(() => inject(world, campusText, -1))
  assert.throws(() => changeRules(world, { mutation: 1.1 }))
  assert.throws(() => changeRules(world, { maxHops: 0.5 }))
  assert.throws(() => advance(world, -1))
})

test('injection and transmission use separate ticks and leave the inputs untouched', () => {
  const empty = createWorld({ density: 1, population: 10 })
  const initial = inject(empty, campusText, 3)
  assert.equal(empty.messages.length, 0)
  assert.deepEqual(initial.messages[0].chain, [3])
  assert.deepEqual(
    initial.residents.filter((r) => r.inbox.length).map((r) => r.id),
    [3],
  )
  const next = advance(initial)
  assert.equal(initial.tick, 0)
  assert.equal(next.tick, 1)
  assert.ok(next.messages.length > 1)
  for (const m of next.messages.slice(1)) {
    assert.equal(m.hop, 1)
    assert.equal(m.from, 3)
    assert.deepEqual(m.chain, [3, m.to])
    assert.equal(m.parent, 0)
    assert.equal(m.text, campusText)
  }
  assert.ok(next.residents.every((r) => Object.keys(r.beliefs).length === +(r.id === 3)))
})

test('isolation and zero sharing stop delivery, the clock ends exactly at the configured tick', () => {
  for (const world of [createWorld({ density: 0 }), changeRules(createWorld(), { sharing: 0 })]) {
    const end = advance(inject(world, campusText), 100)
    assert.equal(end.messages.length, 1)
    assert.equal(end.tick, world.config.duration)
    assert.equal(advance(end).tick, end.tick)
    assert.throws(() => inject(end, '明早集合'))
  }
})

test('each event follows its own parent chain, contacts, and hop limit', () => {
  const initial = inject(
    inject(changeRules(createWorld({ density: 0.4 }), { maxHops: 2 }), campusText),
    '图书馆闭馆',
    1,
  )
  const end = advance(initial, 12)
  assert.ok(end.messages.some((m) => m.topic === 1 && m.hop === 2))
  for (const m of end.messages.filter((m) => m.hop > 0)) {
    const parent = end.messages[m.parent!]
    assert.equal(parent.topic, m.topic)
    assert.equal(parent.to, m.from)
    assert.ok(parent.tick < m.tick)
    assert.ok(m.hop <= 2)
    assert.deepEqual(m.chain, [...parent.chain, m.to])
    assert.ok(end.residents[m.from].relations.some((r) => r.to === m.to))
  }
})
