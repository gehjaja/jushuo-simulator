import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, inject, advance, changeRules } from '../src/core/engine.ts'
import { campusText } from '../src/core/world.ts'
import { replay, fork, serialize, restore } from '../src/core/snapshot.ts'
import { stepWithModel } from '../src/core/step.ts'
import { parseEvent } from '../src/core/content.ts'

function scenario() {
  const start = inject(createWorld({ seed: 2025 }), campusText, 0)
  const middle = changeRules(
    inject(advance(start, 3), { event: '社团招新', time: '周五', location: '礼堂', impact: '暂停开放' }, 8),
    { mutation: 0.75 },
  )
  const end = advance(middle, 9)
  return { start, middle, end }
}

test('a replay rebuilds exact state at any tick, applying edits in order, never future interventions', () => {
  const { start, middle, end } = scenario()
  assert.deepEqual(replay(end, 0), start)
  assert.deepEqual(replay(end, 2), advance(start, 2))
  assert.deepEqual(replay(end, 3), middle)
  assert.deepEqual(replay(end, 7), advance(middle, 4))
  assert.deepEqual(replay(end, 12), end)
  assert.throws(() => replay(middle, 4))
  assert.throws(() => replay(end, -1))
})

test('snapshot JSON can resume mid-flight, including queued messages and all previous ticks', () => {
  const { start, middle, end } = scenario()
  const json = serialize(middle)
  assert.equal(JSON.parse(json).config.seed, 2025)
  assert.deepEqual(advance(restore(json), 9), end)
  assert.deepEqual(replay(restore(json), 0), start)
  assert.throws(() => restore('bad'))
  assert.throws(() => restore('{}'))
  const edited = JSON.parse(json)
  edited.residents[0].traits.honesty = -1
  assert.throws(() => restore(JSON.stringify(edited)))
  const outOfOrder = JSON.parse(json)
  outOfOrder.commands.reverse()
  assert.throws(() => restore(JSON.stringify(outOfOrder)))
})

test('branch clones share history by value but later changes cannot alter the original', () => {
  const { middle, end } = scenario()
  const cloned = fork(end, 3, '禁止改写', { mutation: 0 })
  assert.deepEqual(cloned.log, middle.log)
  assert.equal(cloned.branch.forkTick, 3)
  assert.equal(cloned.branch.parent, end.branch.name)
  assert.equal(cloned.rules.mutation, 0)
  assert.equal(cloned.config.seed, end.config.seed)
  const rerun = advance(cloned, 9)
  assert.ok(rerun.messages.every((m) => m.tick <= 3 || m.mutation === null))
  assert.deepEqual(restore(serialize(rerun)), rerun)
  cloned.residents[0].traits.honesty = 0
  assert.notEqual(end.residents[0].traits.honesty, 0)
  assert.equal(end.rules.mutation, 0.75)
})

test('a high-value model only sees frozen local input, its exact outputs replace messages and replay offline', async () => {
  const start = inject(createWorld({ population: 10, density: 1, seed: 17 }), campusText)
  let calls = 0
  const content = parseEvent('今晚操场有临时安排，延迟开放')
  const model = async (...args: Parameters<Parameters<typeof stepWithModel>[1]>) => {
    assert.equal(args.length, 2)
    const [inbox, beliefs] = args
    assert.ok(inbox.every((m) => m.hop > 0 && !('chain' in m) && !('parent' in m)))
    assert.ok(!('residents' in beliefs) && !('seed' in beliefs) && !('topics' in beliefs))
    assert.throws(() => {
      beliefs.contacts.length = 0
    })
    assert.ok(beliefs.contacts.length >= 5)
    calls++
    return { content, reason: '高连接节点主动改写' }
  }
  const tick1 = await stepWithModel(start, model)
  assert.equal(calls, 0)
  const tick2 = await stepWithModel(tick1, model)
  assert.ok(calls > 0)
  assert.equal(tick2.commands.filter((c) => c.kind === 'model').length, calls)
  assert.ok(tick2.messages.some((m) => m.text === content.text && m.mutation === '模型改写'))
  const end = advance(tick2, 10)
  assert.deepEqual(restore(serialize(end)), end)
  assert.deepEqual(replay(end, 2), tick2)
  assert.deepEqual(replay(end, 1), tick1)
  assert.deepEqual(fork(end, 2, '同点复跑').messages, tick2.messages)
  assert.equal(end.log.filter((e) => e.model).length, calls)
})

test('an unavailable model leaves the rule outcome intact and errors cannot partially apply a tick', async () => {
  const before = advance(inject(createWorld({ population: 10, density: 1, seed: 17 }), campusText))
  const json = serialize(before)
  const declined = await stepWithModel(before, async () => null)
  assert.deepEqual(declined.messages, advance(before).messages)
  assert.deepEqual(restore(serialize(declined)), declined)
  await assert.rejects(
    stepWithModel(before, async () => {
      throw new Error('离线')
    }),
    /离线/,
  )
  assert.equal(serialize(before), json)
})
