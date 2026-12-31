import { localSeed } from '../core/random.ts'
import { decide, viewOf } from './cognition.ts'
import { trace } from './messages.ts'
import { book, replay } from './snapshot.ts'
import type { Frame, Mind, Society, Transmission } from './types.ts'

// Observer-only. Edges are keyed by the exact copy AND the recipient: a
// broadcast has one ledger entry but a separate decision at every destination.
export type Delivery = { message: number; to: number }
type Decision = Frame['people'][number]

function validate(w: Society, edge: Delivery) {
  const m = w.messages[edge.message]
  if (!m?.to.includes(edge.to)) throw new Error('这条消息没有发给该居民')
  return m
}
export function deliveryPath(w: Society, edge: Delivery): Delivery[] {
  validate(w, edge)
  const { path } = trace(w, edge.message)
  return path.flatMap((m, i) => {
    const to = path[i + 1]?.from ?? edge.to
    // Authors receive a memory of their own post. It is not a handoff.
    return m.from !== to && m.to.includes(to) ? [{ message: m.id, to }] : []
  })
}

export function relatedDeliveries(w: Society, edge: Delivery) {
  const m = validate(w, edge)
  const parallel = m.to.filter((id) => id !== edge.to && id !== m.from).map((to) => ({ message: m.id, to }))
  const forward = w.messages
    .filter((s) => s.from === edge.to && s.parent === m.id)
    .flatMap((s) => s.to.filter((to) => to !== s.from).map((to) => ({ message: s.id, to })))
  const copies = w.messages.filter(
    (s) =>
      s.id !== m.id &&
      s.from !== edge.to &&
      s.root === m.root &&
      s.tick <= m.tick &&
      s.side &&
      s.to.includes(edge.to),
  )
  const earlier = copies.find((s) => s.tick < m.tick)
  const concurrent = copies.filter((s) => s.tick === m.tick).map((s) => ({ message: s.id, to: edge.to }))
  return { parallel, forward, concurrent, earliest: earlier ? { message: earlier.id, to: edge.to } : null }
}

function at(w: Society, topic: number, tick: number, id: number) {
  return w.timeline.find((f) => f.topic === topic && f.tick === tick)?.people[id]
}

// Prefer a delivery followed by a change of plan, then a signed copy, then
// the latest incoming message. This ranking is for navigation only.
export function highlightReceipt(w: Society, topic: number, id: number, selected?: number): Delivery | null {
  if (selected !== undefined) {
    const m = w.messages[selected]
    if (m?.topic !== topic || !m.to.length) return null
    const to = m.to.includes(id) && m.from !== id ? id : m.to.find((n) => n !== m.from)
    return to === undefined ? null : { message: selected, to }
  }
  let best: Transmission | undefined
  let rank = -1
  const frames = w.timeline.filter((f) => f.topic === topic)
  for (const m of w.messages) {
    if (m.topic !== topic || !m.to.includes(id) || m.from === id) continue
    const before = frames.find((f) => f.tick === m.tick)?.people[id]
    const after = frames.find((f) => f.tick === m.tick + 1)?.people[id]
    const changed = before?.known && after?.known && after.act !== before.act
    const score = (changed ? 4 : 0) + (m.signed ? 2 : 0) + (m.side ? 1 : 0)
    if (score > rank || (score === rank && m.tick > best!.tick)) {
      best = m
      rank = score
    }
  }
  if (best) return { message: best.id, to: id }
  const sent = w.messages.findLast((m) => m.topic === topic && m.from === id && m.to.some((to) => to !== id))
  return sent ? highlightReceipt(w, topic, id, sent.id) : null
}

function decision(m: Mind): Decision {
  return { known: !!m.heard, belief: m.belief, expectation: m.expectation, act: m.act }
}

// Remove one delivery from the recipient's local inputs for a single decision.
// No replay of downstream actions, no change in incoming peer signals and no
// restoration of a different reading that was already outside the memory cap.
function assess(w: Society, edge: Delivery, prior: (tick: number) => Society) {
  const { to, message } = edge
  const m = validate(w, edge)
  const { tick, topic } = m
  const before = at(w, topic, tick, to)
  const after = at(w, topic, tick + 1, to)
  const erased = w.issues[topic].erased
  if (m.kind === 'lost' || (erased !== null && tick < erased)) return { status: 'erased' as const, before }
  if (!after) return { status: 'pending' as const, before }
  const prev = prior(tick)
  const move = prev.pending[to]
  if (move?.topic === topic && move.act !== undefined) return { status: 'manual' as const, before, after }
  const { beliefs, inbox } = viewOf(
    prev.people[to],
    prev.rules,
    tick + 1,
    localSeed(prev.config.seed, to, 0, tick + 1),
  )
  const actual = decide(inbox, beliefs)
  const kept = new Set(actual.memory.map((r) => r.id))
  if (!kept.has(message)) return { status: 'forgotten' as const, before, after }
  const take = (r: { id: number }) => r.id !== message && kept.has(r.id)
  const retry = decide(inbox.filter(take), { ...beliefs, memory: beliefs.memory.filter(take) })
  const without = decision(retry.minds.find((m) => m.prompt.id === topic)!)
  // The evidence window stays fixed, but 'heard' counts every inbox entry,
  // including those evicted by another arrival in the very same round.
  if (inbox.some((r) => r.id !== message && r.topic === topic)) without.known = true
  const reason = actual.minds.find((m) => m.prompt.id === topic)!.reason
  const otherCarriers = m.signed
    ? [
        ...new Set(
          actual.memory
            .filter(
              (r) => r.id !== message && r.signed && r.from !== m.from && w.messages[r.id].root === m.root,
            )
            .map((r) => r.from),
        ),
      ]
    : []
  const kind = !without.known
    ? 'exposure'
    : after.act !== without.act
      ? 'action'
      : after.belief !== without.belief
        ? 'belief'
        : after.expectation !== without.expectation
          ? 'expectation'
          : 'same'
  const concurrent = relatedDeliveries(w, edge).concurrent.length
  return { status: 'tested' as const, before, after, without, kind, concurrent, reason, otherCarriers }
}
export type Impact = ReturnType<typeof assess>

export function impactOf(w: Society, edge: Delivery) {
  return assess(w, edge, (tick) => replay(book(w), tick))
}
// Sharing one immutable pre-reading world avoids replaying the entire prefix
// once per recipient. Each person still gets an independent local calculation.
export function messageImpacts(w: Society, message: number) {
  const m = w.messages[message]
  if (!m) throw new Error('找不到这条消息')
  let previous: Society | undefined
  const prior = () => (previous ??= replay(book(w), m.tick))
  const results = new Map<number, Impact>()
  for (const to of m.to) if (to !== m.from) results.set(to, assess(w, { message, to }, prior))
  return results
}
