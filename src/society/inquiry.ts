import { inRange } from '../core/world.ts'
import { apply, step } from './engine.ts'
import { current } from './metrics.ts'
import type { Frame, PlayerMove, Society } from './types.ts'

export const arms = ['A', 'B', 'C', 'D'] as const
export type Arm = (typeof arms)[number]
export const conditions = {
  A: { name: '沉默一步', detail: '不查档，暂停本次交流' },
  B: { name: '仅本人看', detail: '本人可核验，不能转发回执' },
  C: { name: '口头转告', detail: '本人可核验，转述不带签名' },
  D: { name: '带签转发', detail: '原样转述时保留签名' },
} as const
export type Inquiry = { start: Society; actor: number; topic: number; lanes: Record<Arm, Society[]> }

export function canAsk(w: Society, actor: number, topic: number) {
  return (
    w.tick < w.config.duration &&
    (w.people[actor]?.minds[topic]?.heard ?? 0) > 0 &&
    !w.pending[actor] &&
    w.commands.length < 256
  )
}

// The intervention is submitted through the ordinary resident API. A in
// particular is controlled silence, not unrestricted autonomous speech.
export function runInquiry(start: Society, actor: number, topic = 0): Inquiry {
  inRange(actor, 0, start.people.length - 1)
  inRange(topic, 0, start.issues.length - 1)
  if (start.tick >= start.config.duration) throw new Error('本轮已结束，请回到较早的一步')
  if (start.pending[actor]) throw new Error('这位居民本步已安排操作，请换人或换一步')
  if (start.commands.length >= 256) throw new Error('已达 256 条操作上限，请换一个起点')
  if (!canAsk(start, actor, topic)) throw new Error('只能选择已读过这个议题的居民')
  function lane(move: PlayerMove) {
    let w = apply(start, { role: 'resident', id: actor }, { type: 'move', actor, move })
    const path = [w]
    while (w.tick < w.config.duration) {
      w = step(w)
      path.push(w)
    }
    return path
  }
  return {
    start,
    actor,
    topic,
    lanes: {
      A: lane({ topic, talk: 'silent' }),
      B: lane({ topic, talk: 'check', transfer: 'private' }),
      C: lane({ topic, talk: 'check', transfer: 'oral' }),
      D: lane({ topic, talk: 'check' }),
    },
  }
}
export function inquiryWorld(run: Inquiry, key: Arm, tick: number) {
  if (!arms.includes(key)) throw new Error('未知查证分支')
  return run.lanes[key][inRange(tick, run.start.tick, run.start.config.duration) - run.start.tick]
}

type Choice = Frame['people'][number]
export type ActionState = 'yes' | 'no' | 'unread'
export const states: ActionState[] = ['yes', 'no', 'unread']
export const stateOf = (p: Choice): ActionState => (!p.known ? 'unread' : p.act ? 'yes' : 'no')

// Unknown is not a negative decision. Count changes in observable choices and
// changes in who heard about the issue separately, including cancelled changes.
export function actionFlow(left: Choice[], right: Choice[]) {
  if (left.length !== right.length) throw new Error('居民数量不一致')
  const links = states.flatMap((from) => states.map((to) => ({ from, to, ids: [] as number[] })))
  const switched: number[] = [],
    exposure: number[] = []
  let more = 0,
    fewer = 0,
    exposureNet = 0
  left.forEach((before, id) => {
    const from = stateOf(before),
      to = stateOf(right[id])
    links.find((l) => l.from === from && l.to === to)!.ids.push(id)
    if (from === to) return
    if (from === 'unread' || to === 'unread') {
      exposure.push(id)
      exposureNet += Number(to === 'yes') - Number(from === 'yes')
    } else {
      switched.push(id)
      if (to === 'yes') more++
      else fewer++
    }
  })
  return {
    links: links.filter((l) => l.ids.length),
    switched,
    exposure,
    more,
    fewer,
    exposureNet,
    net: more - fewer + exposureNet,
  }
}

export function compareAt(run: Inquiry, left: Arm, right: Arm, tick: number) {
  if (left === right) throw new Error('请选择两个不同的分支')
  inRange(tick, run.start.tick, run.start.config.duration)
  const first: { id: number; tick: number }[] = []
  const seen = new Set<number>()
  let flow: ReturnType<typeof actionFlow>
  function at(t: number) {
    const p = current(inquiryWorld(run, left, t), run.topic)
    const q = current(inquiryWorld(run, right, t), run.topic)
    flow = actionFlow(p.people, q.people)
    for (const id of flow.switched) {
      if (!seen.has(id)) {
        seen.add(id)
        first.push({ id, tick: t })
      }
    }
    return {
      tick: t,
      left: p.acting,
      right: q.acting,
      net: flow.net,
      switched: flow.switched.length,
      ever: seen.size,
      more: flow.more,
      fewer: flow.fewer,
      exposure: flow.exposure.length,
      exposureNet: flow.exposureNet,
      focus: flow.switched[0],
    }
  }
  const history = Array.from({ length: tick - run.start.tick + 1 }, (_, i) => at(run.start.tick + i))
  // Only search the inspected prefix. In a tie prefer the earliest peak.
  const peak = history.reduce<(typeof history)[number] | null>(
    (p, x) => (x.switched > (p?.switched ?? 0) ? x : p),
    null,
  )
  return { flow: flow!, first, history, peak }
}

// Attribute delivery only to the root returned to this person at this tick.
// Another valid signature from the same archive is not a copy of this inquiry.
export function receiptAt(run: Inquiry, arm: Arm, tick: number) {
  const world = inquiryWorld(run, arm, tick)
  const first = world.people.map((): { message: number; tick: number; signed: boolean } | null => null)
  const reached: number[] = [],
    held: number[] = []
  const empty = { first, reached, held, root: null }
  if (arm === 'A') return { ...empty, status: 'silent' as const }
  if (tick === run.start.tick) return { ...empty, status: 'pending' as const }
  const returned = run.lanes[arm][1].messages.find(
    (m) =>
      m.tick === run.start.tick + 1 &&
      m.topic === run.topic &&
      m.from === -1 &&
      (m.kind === 'check' || m.kind === 'lost') &&
      m.to.length === 1 &&
      m.to[0] === run.actor,
  )
  if (!returned) throw new Error('该次查档没有返回记录')
  if (returned.kind === 'lost') return { ...empty, status: 'missing' as const }
  const root = returned.id
  // Use the delivery-time ledger for past arrivals. Do not restore the
  // contents of a deleted record or show readers any observer-only identifiers.
  for (let i = 1; i <= tick - run.start.tick; i++) {
    const lane = run.lanes[arm]
    const messages = lane[i].messages
    for (let j = lane[i - 1].messages.length; j < messages.length; j++) {
      const m = messages[j]
      if (m.root !== root || !m.side) continue
      for (const id of m.to)
        if (!first[id]) {
          first[id] = { message: j, tick: m.tick, signed: m.signed }
          reached.push(id)
        }
    }
  }
  for (const p of world.people) {
    if (p.memory.some((m) => m.signed && world.messages[m.id]?.root === root)) held.push(p.id)
  }
  const status = world.messages[root].kind === 'lost' ? ('erased' as const) : ('issued' as const)
  return { first, reached, held, root, status }
}
