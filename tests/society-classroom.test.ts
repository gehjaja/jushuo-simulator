import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { exampleInquiry } from '../src/society/inquiry-record.ts'
import { arms, inquiryWorld, runInquiry } from '../src/society/inquiry.ts'
import { current } from '../src/society/metrics.ts'
import { classAt, routesFor } from '../src/ui/society/classroom.ts'

const { start, view } = exampleInquiry()
const run = runInquiry(start, view.actor, view.topic)

test('the classroom follows the actual reader decisions, including unread seats and changes of mind', () => {
  const scene = classAt(run, 'A', start.tick)
  assert.deepEqual(scene.counts, { attend: 3, absent: 16, unread: 11 })
  assert.equal(scene.doubters, 16)
  assert.deepEqual(scene.changed, [])
  assert.deepEqual(scene.arrivals, [])
  for (const seed of [1115, 30050, 30296]) {
    const { start, view } = exampleInquiry(seed)
    const trial = runInquiry(start, view.actor, view.topic)
    for (const arm of arms)
      for (const w of trial.lanes[arm]) {
        const f = current(w),
          frame = classAt(trial, arm, w.tick)
        assert.deepEqual(frame.counts, {
          attend: f.know - f.acting,
          absent: f.acting,
          unread: w.people.length - f.know,
        })
        assert.equal(frame.doubters, f.doubtingAction)
        assert.equal(frame.seats.length, w.people.length)
        if (w.tick === start.tick) continue
        const before = current(inquiryWorld(trial, arm, w.tick - 1))
        assert.deepEqual(
          frame.changed,
          w.people.flatMap(({ id }) =>
            before.people[id].known && f.people[id].known && before.people[id].act !== f.people[id].act
              ? [id]
              : [],
          ),
        )
      }
  }
})
test('a schedule arriving now is not yet read, and a spoken retelling is not a signed schedule', () => {
  const arrival = classAt(run, 'D', 3)
  assert.deepEqual(arrival.arrivals, [9])
  assert.equal(arrival.seats[9], 'absent')
  assert.equal(routesFor(arrival, 9).reply?.pending, true)
  const next = classAt(run, 'D', 4)
  assert.deepEqual(next.arrivals, [4, 10, 20])
  assert.equal(next.seats[9], 'attend')
  assert.equal(routesFor(next, 9).reply?.pending, false)
  assert.equal(routesFor(next, 4).reply?.pending, true)
  assert.equal(routesFor(classAt(run, 'C', 4), 4).reply?.signed, false)
  assert.equal(routesFor(classAt(run, 'B', 12), 4).reply, null)
  assert.equal(routesFor(classAt(run, 'A', 12), 9).reply, null)
  assert.equal(classAt(run, 'C', 12).reached, 6)
  assert.equal(classAt(run, 'D', 12).reached, 27)
})
test('rumor and schedule paths use the real ledger up to the displayed round only', () => {
  const first = classAt(run, 'A', 2)
  const heard = routesFor(first, 9)
  assert.deepEqual(heard.rumor?.path, [0, 9])
  assert.deepEqual(heard.echo?.path, [0, 3, 9])
  assert.equal(heard.reply, null)
  assert.equal(routesFor(classAt(run, 'D', 4), 14).reply, null)
  const path = routesFor(classAt(run, 'D', 5), 14).reply!
  assert.deepEqual(path.path, [-1, 9, 20, 14])
  assert.equal(path.signed, true)
  assert.equal(path.pending, true)
  assert.equal(routesFor(classAt(run, 'D', 6), 14).reply?.pending, false)
  assert.deepEqual(routesFor(classAt(run, 'D', 12), 7).reply, null)
})
test('the highlighted exchange is a real delivery from this round, never an inferred causal link', () => {
  const story = classAt(run, 'D', 4)
  const relay = story.exchange
  assert.equal(relay?.from, 9)
  assert.deepEqual(relay?.to, [4, 10, 20])
  assert.equal(relay?.signed, true)
  assert.equal(classAt(run, 'C', 4).exchange?.signed, false)
  for (const arm of arms) {
    for (const w of run.lanes[arm]) {
      const scene = classAt(run, arm, w.tick)
      if (!scene.exchange) continue
      const message = scene.exchange
      assert.equal(message.tick, w.tick)
      assert.equal(w.messages[message.id], message)
      assert.ok(message.to.length)
      assert.ok(message.side !== 0)
      assert.ok(!message.to.includes(message.from))
      if (scene.arrivals.length) assert.equal(message.root, scene.first[run.actor]?.message)
    }
  }
})
