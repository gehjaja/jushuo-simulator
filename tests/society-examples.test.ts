import test from 'node:test'
import assert from 'node:assert/strict'
import { echoExample, volunteerExample } from '../src/society/examples.ts'
import { progress, launch } from '../src/society/parallel.ts'
import { provenance } from '../src/society/messages.ts'
import { current } from '../src/society/metrics.ts'
import { advance, createSociety } from '../src/society/engine.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
test('a reproducible demonstration has five distinct friends, a single hidden origin and contrasting convictions', () => {
  const { world, person, topic } = echoExample()
  const received = provenance(world, person, topic)
  assert.deepEqual(
    [received.senders, received.origins, received.receipts, received.largestEcho],
    [5, 1, 5, 5],
  )
  assert.ok(!received.echoes[0].senders.includes(received.echoes[0].origin))
  assert.ok(world.people[person].minds[topic].belief < 0.5)
  const [a, , c] = progress(launch(world, 1, 'behavior'), 2).lanes
  assert.equal(c.world.people[person].minds[topic].assumed, 5)
  assert.ok(c.world.people[person].minds[topic].belief > 0.75)
  assert.deepEqual(a.world, world)
  assert.deepEqual(restore(serialize(world, true)), world)
})
test('a volunteer provides a real first registration; the group does not start in the paired control', () => {
  const w = volunteerExample()
  assert.ok(current(w).acting >= current(w).quorum)
  assert.equal(current(advance(createSociety(w.config), w.tick)).acting, 0)
  assert.equal(w.commands.length, 1)
})
