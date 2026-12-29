import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, inject, advance } from '../src/core/engine.ts'
import { campusText } from '../src/core/world.ts'
import { project } from '../src/core/isolation.ts'
import { decide } from '../src/core/decision.ts'

function delivered() {
  const start = inject(createWorld({ population: 10, density: 1 }), campusText)
  const world = advance(start)
  const message = world.messages[1]
  const viewer = world.residents[message.to]
  return { world, message, viewer }
}

test('resident input is a frozen projection of just received content and own beliefs', () => {
  const { world, message, viewer } = delivered()
  const tainted = {
    ...message,
    secret: world,
    text: '有人说要停电',
    event: '停电',
    chain: [999, 88, viewer.id],
  }
  const view = project([tainted], viewer, undefined, world.rules, 18)
  assert.deepEqual(Object.keys(view).sort(), ['beliefs', 'inbox'])
  assert.deepEqual(Object.keys(view.inbox[0]).sort(), [
    'event',
    'from',
    'hop',
    'impact',
    'location',
    'modifiers',
    'text',
    'time',
  ])
  assert.deepEqual(Object.keys(view.beliefs).sort(), [
    'contacts',
    'entropy',
    'id',
    'mood',
    'prior',
    'role',
    'rules',
    'traits',
  ])
  assert.equal(view.inbox[0].text, '有人说要停电')
  assert.ok(!JSON.stringify(view).includes('天文社试拍星空'))
  assert.throws(() => {
    view.inbox[0].modifiers.push('内幕')
  })
  assert.throws(() => {
    view.beliefs.contacts[0].trust = 1
  })
  assert.throws(() => {
    view.beliefs.traits.honesty = 0
  })
  assert.notEqual(view.beliefs.traits, viewer.traits)
  assert.equal(Object.isFrozen(viewer.traits), false)
})

test('the runtime rejects messages or prior beliefs delivered to another resident', () => {
  const { world, message, viewer } = delivered()
  assert.throws(() => project([world.messages[0]], viewer, undefined, world.rules, 2))
  assert.throws(() => project([message], viewer, world.messages[0], world.rules, 2))
})

test('the same inbox and local state yield identical choices despite foreign state changes', () => {
  const { world, message, viewer } = delivered()
  const view = () => project([message], viewer, undefined, world.rules, 42)
  const first = decide(view().inbox, view().beliefs)
  world.residents[0].traits.honesty = 0
  world.residents[0].mood = 1
  world.topics[0].impact = '秘密'
  world.messages[0].text = '更改原文'
  const second = decide(view().inbox, view().beliefs)
  assert.deepEqual(first, second)
  assert.ok(first.confidence > 0 && first.confidence <= 1)
})

test('stronger perceived authority changes confidence only when weighted', () => {
  const { world, message, viewer } = delivered()
  const confidence = (weight: number, authority: number) => {
    viewer.relations.find((edge) => edge.to === message.from)!.authority = authority
    const v = project([message], viewer, undefined, { ...world.rules, authority: weight }, 14)
    return decide(v.inbox, v.beliefs).confidence
  }
  assert.equal(confidence(0, 0), confidence(0, 1))
  assert.ok(confidence(1, 1) > confidence(1, 0))
})

test('an unobserved simultaneous event cannot perturb another group through global topic numbering', () => {
  const start = createWorld()
  const alone = advance(inject(start, campusText), 2)
  const together = advance(inject(inject(start, '社区活动，尚未通知校园', 29), campusText), 2)
  const foreign = new Set(together.log.filter((e) => e.topic === 0).map((e) => e.actor))
  assert.ok(together.log.filter((e) => e.topic === 1).every((e) => !foreign.has(e.actor)))
  const visible = (world: typeof start, topic: number) =>
    world.log
      .filter((e) => e.topic === topic)
      .map((e) => ({
        actor: e.actor,
        tick: e.tick,
        evidence: e.evidence,
        action: e.action,
        reason: e.reason,
        outputs: e.outputs.map((i) => [world.messages[i].to, world.messages[i].text]),
      }))
  assert.deepEqual(visible(together, 1), visible(alone, 0))
})
