import type { Message, World } from './types.ts'
import { unknown, type Slots, requireText } from './slots.ts'
import { campusText } from './world.ts'

export type Observation = { mode: 'campus' | 'literal' | 'novel' | 'impact'; phrase: string }
export const campusObservation: Observation = { mode: 'campus', phrase: '学校取消夜跑' }

// Historical observer only. Nothing in the engine or the two decision inputs uses this predicate.
export function mentionsCancellation(m: Slots) {
  return [m.event, m.impact].some((slot) =>
    /^(?:学校|校方)?(?:决定|宣布|通知)?(?:取消(?:今晚的?)?夜跑(?:活动)?|(?:今晚的?)?夜跑(?:活动)?(?:已|被)?取消)[！。!]?$/u.test(
      slot.trim(),
    ),
  )
}

export function observationFor(world: World, topic = 0, phrase = '', exactImpact = false): Observation {
  const query = phrase.trim()
  if (exactImpact) return { mode: 'impact', phrase: requireText(query, 168) }
  if (query) return { mode: 'literal', phrase: requireText(query, 160) }
  return world.topics[topic]?.text === campusText
    ? { ...campusObservation }
    : { mode: 'novel', phrase: '新增说法' }
}

export function matchesClaim(m: Slots, root: Slots, observation: Observation) {
  switch (observation.mode) {
    case 'impact':
      return m.impact === observation.phrase
    case 'literal':
      return m.event.includes(observation.phrase) || m.impact.includes(observation.phrase)
    case 'campus':
      return mentionsCancellation(m)
    case 'novel':
      return (
        (m.impact !== unknown && m.impact !== root.impact) || (m.event !== unknown && m.event !== root.event)
      )
  }
}

// A delivery is different from retention, endorsement, or transmission by a new person.
export function track(world: World, topic: number, observation: Observation) {
  const root = world.topics[topic]
  if (!root) return null
  const matches = (m: Message) => matchesClaim(m, root, observation)
  const recipients = new Set<number>()
  let first: Message | undefined
  let relayed = false
  for (const m of world.messages) {
    if (m.topic !== topic || !matches(m)) continue
    first ??= m
    recipients.add(m.to)
    if (m.parent !== null) {
      const parent = world.messages[m.parent]
      if (
        parent.hop > 0 &&
        matches(parent) &&
        (observation.mode !== 'novel' || (parent.impact === m.impact && parent.event === m.event))
      )
        relayed = true
    }
  }
  if (!first) return null
  const retained = world.residents.filter((r) => {
    const memory = r.beliefs[topic]
    return memory && matches(world.messages[memory.message])
  }).length
  const archived = world.log.some((e) => e.evidence?.archived && e.outputs.includes(first!.id))
  const origin = !first.hop
    ? 'input'
    : archived
      ? 'archive'
      : first.mutation === '模型改写'
        ? 'model'
        : first.mutation === '自定义改写'
          ? 'custom'
          : 'rule'
  return {
    message: first.id,
    tick: first.tick,
    actor: first.from,
    audience: recipients.size,
    retained,
    origin,
    relayed,
  }
}
