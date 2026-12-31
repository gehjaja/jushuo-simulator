import { localSeed } from '../core/random.ts'
import { inRange } from '../core/world.ts'
import { decide, peerCues, viewOf } from './cognition.ts'
import { inquiryWorld, receiptAt, type ActionState, type Arm, type Inquiry } from './inquiry.ts'
import type { Mind, Reading } from './types.ts'

export const masks = ['actual', 'withoutReceipt', 'withoutPeers', 'withoutBoth'] as const
export const maskLabels = {
  actual: '原判断',
  withoutReceipt: '遮住本次回执链',
  withoutPeers: '暂停推测同伴',
  withoutBoth: '同时遮住两项',
} as const

function reading(m: Mind) {
  const state: ActionState = m.heard ? (m.act ? 'yes' : 'no') : 'unread'
  return { state, belief: m.belief, expectation: m.expectation, score: m.score, threshold: m.threshold }
}

// A one-decision sensitivity check. The observer identifies message numbers
// from a particular family, then WITHHOLDS those readings. Neither the ledger
// nor the other branch ever enters a resident's inputs. No messages are sent.
export function localProbe(run: Inquiry, arm: Arm, id: number, tick: number) {
  const { topic } = run
  const now = inquiryWorld(run, arm, tick)
  inRange(id, 0, now.people.length - 1)
  if (tick === run.start.tick) return { status: 'fork' as const }
  const outcome = now.people[id].minds[topic]
  if (!outcome.heard) return { status: 'unread' as const }
  const prev = inquiryWorld(run, arm, tick - 1)
  const move = prev.pending[id]
  if (move?.topic === topic && move.act !== undefined) return { status: 'manual' as const }
  const { inbox, beliefs } = viewOf(
    prev.people[id],
    prev.rules,
    tick,
    localSeed(prev.config.seed, id, 0, tick),
  )
  const replay = decide(inbox, beliefs).minds.find((m) => m.prompt.id === topic)!
  const retained = replay.used
  const root = receiptAt(run, arm, tick - 1).root
  const focal = root === null ? [] : retained.filter((i) => prev.messages[i].root === root)
  const letters = [...beliefs.memory, ...inbox].filter((r) => retained.includes(r.id))
  const cues = peerCues(topic, letters, beliefs)
  // Preserve the memory cutoff, even when removing a message would make room
  // for a forgotten one. Decisions about other topics have no outward effects.
  const kept = new Set([...beliefs.memory, ...inbox].slice(-beliefs.rules.capacity).map((r) => r.id))
  const visible = (r: Reading) => kept.has(r.id) && !focal.includes(r.id)
  function retry(hide: boolean, pause: boolean) {
    const b = {
      ...beliefs,
      memory: hide ? beliefs.memory.filter(visible) : beliefs.memory,
      rules: pause ? { ...beliefs.rules, peerEvidence: 'none' as const } : beliefs.rules,
    }
    const output = decide(hide ? inbox.filter(visible) : inbox, b)
    const mind = output.minds.find((m) => m.prompt.id === topic)!
    return reading(mind)
  }
  const actual = reading(replay)
  const withoutPeers = retry(false, true)
  const rows = {
    actual,
    withoutReceipt: focal.length ? retry(true, false) : actual,
    withoutPeers,
    withoutBoth: focal.length ? retry(true, true) : withoutPeers,
  }
  return {
    status: 'ready' as const,
    retained,
    focal,
    cues,
    rows,
    prior: prev.people[id].minds[topic].expectation,
  }
}
export type Probe = ReturnType<typeof localProbe>
