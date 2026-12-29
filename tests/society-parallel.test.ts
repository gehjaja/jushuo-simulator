import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { book, replay, restore, serialize } from '../src/society/snapshot.ts'
import {
  launch,
  progress,
  report,
  markdown,
  saveComparison,
  resumeComparison,
  table,
} from '../src/society/parallel.ts'
import { current } from '../src/society/metrics.ts'
const god = { role: 'god' } as const
function history() {
  const w = advance(createSociety({ scenario: 'erasure', population: 12, density: 1 }), 2)
  const x = apply(w, god, {
    type: 'introduce',
    issue: { truth: true, claim: '周末延迟开馆', fact: '有值班表', yes: '晚点去', no: '照常去' },
    side: 1,
    from: 1,
    audience: 'all',
  })
  const queued = apply(
    x,
    { role: 'resident', id: 3 },
    { type: 'move', actor: 3, move: { topic: 1, talk: 'check', act: false } },
  )
  return apply(advance(queued, 5), god, { type: 'rules', patch: { resources: 2 } })
}
test('full and compact snapshots replay exactly at every command boundary', () => {
  const w = history()
  const end = advance(w)
  assert.deepEqual(restore(serialize(end)), end)
  assert.deepEqual(restore(serialize(end, true)), end)
  assert.deepEqual(replay(book(end), 5), w)
  assert.equal(replay(book(w), 1).issues.length, 1)
  assert.equal(replay(book(end), 2).pending[3].talk, 'check')
  assert.deepEqual(advance(replay(book(end), 5)), end)
  assert.equal(replay(book(w), 3).issues[0].onFile, false)
  assert.ok(serialize(w, true).length < serialize(w).length / 8)
  assert.throws(() => replay(book(w), 6))
})
test('snapshots reject fabricated beliefs, inappropriate actor actions, altered history, and unsupported fields', () => {
  const w = history()
  const input = structuredClone(w)
  input.people[1].minds[0].belief = 0.99999
  assert.throws(() => restore(JSON.stringify(input)), /回放/)
  const short = book(w)
  assert.throws(() => restore('null'))
  assert.throws(() => restore('not JSON'))
  assert.throws(() => restore(JSON.stringify({ ...short, injection: true })))
  assert.throws(() => restore(JSON.stringify({ ...short, tick: 1 })))
  assert.throws(() => restore(JSON.stringify({ ...short, commands: [...short.commands].reverse() })))
  assert.throws(() => restore(JSON.stringify({ ...short, format: 'jushuo/3' })))
  const fake = structuredClone(short)
  fake.commands[1].op = { type: 'move', actor: 100, move: { topic: 0, talk: 'check' } }
  assert.throws(() => restore(JSON.stringify(fake)))
  assert.deepEqual(w, history())
})
test('four independent worlds share the same past, then apply one transparent change per branch', () => {
  const base = advance(createSociety({ seed: 42 }), 5)
  const original = structuredClone(base)
  const batch = launch(base, 2)
  const [a, b, c, d] = batch.lanes
  assert.equal(batch.fork, 2)
  assert.deepEqual(a.world, replay(book(base), 2))
  assert.equal(a.world.commands.length, 0)
  assert.deepEqual(b.world.rules, { ...a.world.rules, open: true })
  assert.deepEqual(c.world.rules, { ...a.world.rules, institution: true })
  assert.deepEqual(d.world.rules, { ...a.world.rules, capacity: 2 })
  for (const other of [b, c, d]) {
    assert.notStrictEqual(a.world.people[1], other.world.people[1])
    assert.deepEqual(a.world.timeline.slice(0, 2), other.world.timeline.slice(0, 2))
    assert.equal(other.world.commands.at(-1)?.tick, 2)
    assert.deepEqual(
      a.world.people.map((p) => p.traits),
      other.world.people.map((p) => p.traits),
    )
  }
  assert.ok(b.world.people.every((p) => p.inbox.some((m) => m.kind === 'public')))
  assert.ok(c.world.people.some((p) => p.inbox.some((m) => m.kind === 'agency')))
  assert.ok(c.world.people.some((p) => !p.inbox.some((m) => m.kind === 'agency')))
  assert.ok(d.world.people.every((p) => p.memory.length <= 2))
  const next = progress(batch, 3)
  assert.equal(next.lanes[1].world.tick, 3)
  assert.ok(next.lanes[1].world.people.every((p) => p.minds[0].belief === 0.015))
  assert.ok(next.lanes[1].world.people.every((p) => !p.minds[0].act))
  assert.equal(batch.lanes[0].world.tick, 2)
  const done = progress(next)
  assert.deepEqual(done.lanes[0].world, advance(base))
  assert.deepEqual(base, original)
  assert.deepEqual(resumeComparison(saveComparison(done)), done)
})
test('differences and first divergent residents match conditions on the actual histories', () => {
  const batch = progress(launch(createSociety({ seed: 42 })))
  const r = report(batch, 0)
  assert.equal(r.rows.length, 4)
  const [a, b] = r.rows
  assert.deepEqual(a.first, null)
  assert.equal(a.delta.acting, 0)
  assert.equal(a.frame.acting, current(batch.lanes[0].world).acting)
  assert.equal(b.first?.tick, 1)
  assert.equal(b.first?.actions.length, 29)
  assert.equal(b.first?.beliefs.length, 30)
  assert.equal(b.delta.acting, b.frame.acting - a.frame.acting)
  assert.equal(b.delta.meanTrust, Math.round((b.frame.meanTrust - a.frame.meanTrust) * 10000) / 10000)
  assert.ok(a.peak.doubtingAction >= 30)
  assert.ok(b.peak.doubtingAction < 30)
  assert.ok(b.keyPeople.length > 0)
  assert.ok(markdown(r).includes('信息公开'))
  assert.ok(markdown(r).includes('现实'))
  assert.equal(table(r).trim().split('\n').length, 5)
  assert.deepEqual(report(resumeComparison(saveComparison(batch)), 0), r)
})
test('an already active policy is a documented no-op, a removed archive cannot be magically recovered', () => {
  const w = advance(createSociety({ scenario: 'erasure', rules: { open: true, capacity: 1 } }), 4)
  const batch = progress(launch(w))
  assert.equal(batch.lanes[1].changed, false)
  assert.equal(batch.lanes[3].changed, false)
  assert.deepEqual(batch.lanes[1].world, batch.lanes[0].world)
  assert.ok(batch.lanes.every((l) => l.world.messages.every((m) => !m.signed)))
  assert.throws(() => launch(w, 5))
  assert.throws(() => launch(advance(w)))
  assert.throws(() => report(batch, 2))
  assert.throws(() => resumeComparison(saveComparison(batch).replace('"fork":4', '"fork":488')))
})
test('alternative behavioral experiment can isolate social pressure and mistakes about independence', () => {
  const batch = progress(launch(createSociety(), 0, 'behavior'))
  const [a, b, c, d] = batch.lanes
  assert.deepEqual(b.world.rules, { ...a.world.rules, pressure: 0 })
  assert.deepEqual(c.world.rules, { ...a.world.rules, countVoices: true })
  assert.deepEqual(d.world.rules, { ...a.world.rules, sharing: 0 })
  assert.equal(b.world.timeline[1].doubtingAction, 0)
  assert.equal(a.world.timeline[1].doubtingAction, 29)
  assert.equal(a.world.timeline[2].doubtingAction, 30)
  assert.deepEqual(batch, resumeComparison(saveComparison(batch)))
})
test('a resident revisiting the same tick may revise only their own queued decision without changing the original', async () => {
  const { reviseMove } = await import('../src/society/snapshot.ts')
  const { echoExample } = await import('../src/society/examples.ts')
  const initial = replay(book(echoExample().world), 0)
  const old = serialize(initial)
  const next = reviseMove(initial, { role: 'resident', id: 2 }, { topic: 1, talk: 'silent', act: false })
  assert.equal(serialize(initial), old)
  assert.deepEqual(next.pending[1], initial.pending[1])
  assert.equal(next.pending[2].talk, 'silent')
  assert.equal(next.commands.length, initial.commands.length)
  assert.deepEqual(restore(serialize(next)), next)
  assert.throws(() => reviseMove(initial, god, { topic: 1, talk: 'silent' }))
  assert.throws(() => reviseMove(initial, { role: 'resident', id: 6 }, { topic: 1, talk: 'silent' }))
  assert.equal(advance(next, 1).people[6].inbox.filter((m) => m.topic === 1).length, 4)
})
test('the fork itself is not counted as a post-intervention step', () => {
  const origin = advance(createSociety(), 2)
  const r = report(launch(origin, 2))
  assert.equal(r.rows[0].frame.doubtingAction, 30)
  assert.equal(r.rows[0].peakCount, 0)
  const csv = table(r)
    .trim()
    .split('\n')
    .map((line) => line.split(','))
  assert.equal(csv[1][csv[0].indexOf('peak_doubting')], '')
})
