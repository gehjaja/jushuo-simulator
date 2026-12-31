// Reproducibility check, not a prevalence study. One deterministic group
// delivery in each paired world is sufficient to exercise multiple recipients.
import { strict as assert } from 'node:assert'
import { advance, createSociety, step } from '../src/society/engine.ts'
import { current } from '../src/society/metrics.ts'
import { messageImpacts } from '../src/society/influence.ts'
import { book, replay } from '../src/society/snapshot.ts'

let worlds = 0,
  checked = 0,
  capped = 0
for (let seed = 0; seed < 100; seed++) {
  for (const checking of [0, 0.18]) {
    const start = createSociety({
      seed,
      scenario: 'morning',
      population: 30,
      duration: 12,
      rules: { capacity: 30, checking },
    })
    const end = advance(start, start.config.duration)
    const candidates = end.messages.filter(
      (m) => m.tick > 0 && m.tick < end.tick && m.to.length > 1 && m.kind !== 'lost',
    )
    const message = candidates[(seed * 19 + 7) % candidates.length]
    assert.ok(message)
    const prior = replay(book(end), message.tick)
    const unread = messageImpacts(prior, message.id)
    const results = messageImpacts(end, message.id)
    const recipients = message.to.filter((to) => to !== message.from)
    assert.deepEqual([...results.keys()], recipients)

    // All decisions finish before anyone's new speech can arrive. Removing
    // this copy for all its recipients in one engine step is therefore an
    // independent reference for each isolated calculation in the viewer.
    const people = prior.people.map((person) => {
      if (!recipients.includes(person.id)) return person
      const overflow = Math.max(0, person.memory.length + person.inbox.length - prior.rules.capacity)
      // For this fixture all evictions are from previous memory. Freeze the
      // original boundary so no old evidence comes back in the retry.
      assert.ok(overflow <= person.memory.length)
      if (overflow) capped++
      return {
        ...person,
        memory: person.memory.slice(overflow),
        inbox: person.inbox.filter((m) => m.id !== message.id),
      }
    })
    const actual = current(step(prior))
    const masked = current(step({ ...prior, people }))
    for (const [id, x] of results) {
      const where = 'seed=' + seed + ' checking=' + checking + ' message=' + message.id + ' recipient=' + id
      assert.equal(unread.get(id)?.status, 'pending', where)
      assert.equal(x.status, 'tested', where)
      const after = actual.people[id],
        without = masked.people[id]
      assert.deepEqual(x.after, after, where)
      assert.deepEqual(x.without, without, where)
      assert.equal(x.kind === 'action', without.known && after.act !== without.act, where)
      assert.equal(x.kind === 'exposure', !without.known, where)
      checked++
    }
    worlds++
  }
}
assert.ok(capped > 0)
console.log(
  '100 个种子，' +
    worlds +
    ' 个世界，' +
    checked +
    ' 次收件人判断与整轮重算一致，包含 ' +
    capped +
    ' 次达到记忆上限的判断。',
)
