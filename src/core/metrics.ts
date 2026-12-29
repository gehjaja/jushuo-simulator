import { campusObservation, observationFor, track } from './observation.ts'
import { distortion, variantKey } from './content.ts'
import { round } from './random.ts'
import type { Entry, Message, Rules, World } from './types.ts'
import { defaults } from './world.ts'
import { optionsFor } from './evolution.ts'

export function trace(world: World, id: number): Message[] {
  const result: Message[] = []
  let current: number | null = id
  while (current !== null) {
    const message: Message = world.messages[current]
    if (!message || (message.parent !== null && message.parent >= current)) throw new Error('传播链异常')
    result.unshift(message)
    current = message.parent
  }
  return result
}

export type Milestone = { tick: number; actor: number; message: number; title: string }
type Point = { tick: number; reach: number; distortion: number; trust: number; variants: number }

// Retained for consumers of the v1 campus metric. Cross-event reports use observationFor.
export function trackClaim(world: World, topic = 0, phrase = '') {
  return track(world, topic, phrase.trim() ? observationFor(world, topic, phrase) : campusObservation)
}

// Observer-only aggregation. Each delivered copy is a node of the provenance tree.
// Source is counted in reach and the variant histogram, never in mean path loss.
function collect(world: World, topic: number) {
  const root = world.topics[topic]
  const initialKey = root && variantKey(root)
  const reached = new Set<number>()
  const milestones: Milestone[] = []
  const variants = new Map<string, { first: Message; people: Set<number>; count: number; total: number }>()
  const trend: Point[] = []
  let edges = 0,
    trust = 0
  for (const r of world.residents)
    for (const edge of r.relations) {
      edges++
      trust += edge.initialTrust
    }
  const initialTrust = trust / (edges || 1)
  let lossBp = 0,
    slots = 0,
    changed = 0,
    copies = 0
  let messageIndex = 0,
    actionIndex = 0
  function milestone(m: Message, title: string) {
    if (!milestones.some((p) => p.title === title))
      milestones.push({ tick: m.tick, actor: m.from, message: m.id, title })
  }
  for (let tick = 0; tick <= world.tick; tick++) {
    while (world.log[actionIndex]?.tick === tick) trust += world.log[actionIndex++].trustDelta
    while (world.messages[messageIndex]?.tick === tick) {
      const m = world.messages[messageIndex++]
      if (m.topic !== topic) continue
      reached.add(m.to)
      const key = variantKey(m)
      const delta = distortion(root, m)
      if (!variants.has(key)) variants.set(key, { first: m, count: 0, people: new Set(), total: 0 })
      const version = variants.get(key)!
      version.count++
      version.people.add(m.to)
      // Use integer basis points so an exact half-way mean cannot round down
      // because earlier deliveries introduced binary floating-point error.
      const scoreBp = Math.round(delta.score * 10000)
      version.total += scoreBp
      if (m.hop) {
        copies++
        if (key !== initialKey) changed++
        lossBp += scoreBp
        slots += delta.slots
      }
      if (m.mutation) milestone(m, m.mutation)
      if (reached.size * 2 >= world.config.population) milestone(m, '到达半数居民')
    }
    if (tick >= (root?.tick ?? 0)) {
      trend.push({
        tick,
        reach: reached.size / world.config.population,
        variants: variants.size,
        distortion: Math.round(lossBp / (copies || 1)) / 10000,
        trust: round(trust / (edges || 1)),
      })
    }
  }
  return {
    trend,
    copies,
    slots,
    changed,
    initialTrust,
    trust,
    edges,
    reached,
    milestones,
    variants,
  }
}

export function series(world: World, topic = 0) {
  return collect(world, topic).trend
}

export function measure(world: World, topic = 0) {
  const data = collect(world, topic)
  const last = data.trend.at(-1)!
  return {
    reach: last.reach,
    reached: data.reached.size,
    deliveries: data.copies,
    distortion: last.distortion,
    slotDeviation: round(data.slots / (data.copies || 1)),
    changedShare: round(data.changed / (data.copies || 1)),
    trust: last.trust,
    trustChange: Number((data.trust / (data.edges || 1) - data.initialTrust).toFixed(6)),
    variants: [...data.variants.values()].map(({ first, count, people, total }) => ({
      text: first.text,
      message: first.id,
      count,
      audience: people.size,
      distortion: Math.round(total / count) / 10000,
    })),
    milestones: data.milestones,
    cancellation: trackClaim(world, topic),
  }
}

export type Metrics = ReturnType<typeof measure>
function rulesDuring(w: World) {
  const changes = new Map<number, Rules>()
  for (const cmd of w.commands) if (cmd.kind === 'rules') changes.set(cmd.tick, cmd.rules)
  let applied = defaults
  return Array.from({ length: w.tick }, (_, i) => {
    applied = changes.get(i) ?? applied
    return applied
  })
}

// Conditions at the decision boundary matter. Later rule changes must never
// rewrite the explanation of an earlier draw, even on the same numbered tick.
export function explainSelection(world: World, entry: Entry) {
  const selected = entry.evidence?.evolution?.rule
  if (!selected) return null
  const policy = rulesDuring(world)[entry.tick - 1].evolution
  const options = optionsFor(world.messages[entry.selected], policy, world.residents[entry.actor].agenda)
  const choice = options.find((o) => o.id === selected)
  if (!choice) throw new Error('改写记录与该步规则不一致')
  const total = options.reduce((sum, item) => sum + item.weight, 0)
  return {
    options,
    probability: choice.weight / (total * choice.possibilities),
    possibilities: choice.possibilities,
  }
}

export function differences(left: World, right: World) {
  const origin = (w: World) => JSON.stringify([{ ...w.config, name: '' }, w.topics])
  const keys = Object.keys(left.rules) as (keyof Rules)[]
  const different = (a: Rules, b: Rules, key: keyof Rules) =>
    key === 'evolution' ? JSON.stringify(a.evolution) !== JSON.stringify(b.evolution) : a[key] !== b[key]
  const rules = keys.filter((k) => different(left.rules, right.rules, k))
  const a = rulesDuring(left),
    b = rulesDuring(right)
  const earlierRules = keys.filter(
    (k) => !rules.includes(k) && a.some((rule, i) => b[i] && different(rule, b[i], k)),
  )
  const sameOrigin = origin(left) === origin(right)
  const withoutKnowledge = (w: World) =>
    JSON.stringify([{ ...w.config, name: '', knowledge: undefined }, w.topics])
  const knowledgeOnly =
    !sameOrigin && !rules.length && !earlierRules.length && withoutKnowledge(left) === withoutKnowledge(right)
  return { sameOrigin, knowledgeOnly, rules, earlierRules }
}

// Match decisions by participant and time. Message IDs drift when one arm stops forwarding.
export function firstDivergence(left: World, right: World, a = 0, b = 0) {
  const diff = differences(left, right)
  if (!left.topics[a] || !right.topics[b] || a !== b || (!diff.sameOrigin && !diff.knowledgeOnly)) return null
  const index = (w: World) =>
    new Map(
      w.log
        .filter((e) => e.topic === a && e.action !== 'inject')
        .map((e) => [e.tick * w.config.population + e.actor, e]),
    )
  const signature = (w: World, e?: Entry) =>
    e &&
    JSON.stringify([
      e.action,
      e.outputs.map((i) => {
        const m = w.messages[i]
        return [m.to, variantKey(m), m.text]
      }),
    ])
  const first = index(left),
    second = index(right)
  const keys = [...new Set([...first.keys(), ...second.keys()])].sort((x, y) => x - y)
  for (const key of keys) {
    const l = first.get(key),
      r = second.get(key)
    const e = (l ?? r)!
    if (e.tick > Math.min(left.tick, right.tick)) break
    if (signature(left, l) !== signature(right, r)) {
      return { tick: e.tick, actor: e.actor, left: l ?? null, right: r ?? null }
    }
  }
  return null
}
