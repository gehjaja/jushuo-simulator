import { inquiryWorld, receiptAt, type Arm, type Inquiry } from '../../society/inquiry.ts'
import { current } from '../../society/metrics.ts'
import { highlightReceipt, type Delivery } from '../../society/influence.ts'
import { trace } from '../../society/messages.ts'
import type { Transmission } from '../../society/types.ts'

export const plans = { attend: '去上课', absent: '不去', unread: '还没读' }
export const choices = { A: '先不回应', B: '只给自己看', C: '只转述结果', D: '附上课表原件' }
export type Seat = keyof typeof plans

// Observer projection of the morning example. Unknown seats have no decision yet.
// The two clocks (delivery now, reading next round) must stay separate.
export function classAt(run: Inquiry, arm: Arm, tick: number) {
  const { topic, actor } = run
  const world = inquiryWorld(run, arm, tick)
  const frame = current(world, topic)
  const seats = frame.people.map(({ known, act }): Seat => (!known ? 'unread' : act ? 'absent' : 'attend'))
  const counts = { attend: 0, absent: 0, unread: 0 }
  const changed: number[] = []
  const before = tick > run.start.tick ? current(inquiryWorld(run, arm, tick - 1), topic).people : null
  seats.forEach((seat, id) => {
    counts[seat]++
    if (before?.[id].known && seat !== 'unread' && before[id].act !== frame.people[id].act) changed.push(id)
  })
  const { first, reached } = receiptAt(run, arm, tick)
  const arrivals = reached.filter((id) => first[id]!.tick === tick)
  // Follow one real message per round, preferring a new arrival of the
  // schedule. Do not draw an inference from the student's changed decision.
  const exchange = arrivals.length
    ? world.messages[first[arrivals[0]]!.message]
    : world.messages.find(
        (m) => m.tick === tick && m.topic === topic && m.from >= 0 && m.side === 1 && m.to.length,
      )
  return {
    world,
    topic,
    actor,
    arm,
    tick,
    counts,
    seats,
    changed,
    exchange,
    arrivals,
    first,
    reached: reached.length,
    doubters: frame.doubtingAction,
  }
}

export type Classroom = ReturnType<typeof classAt>

// This choice only points the walkthrough at a readable path. As in the lab's
// example picker, it does not edit the message, the agent or the decision.
export function featuredDelivery(scene: Classroom, playing: boolean): Delivery | null {
  const { world, actor, topic, exchange, first, arm } = scene
  if (playing && exchange) return highlightReceipt(world, topic, actor, exchange.id)
  if (arm !== 'A' && first[actor]) {
    const wang = 14
    const relay = first.findIndex((x) => x && world.messages[x.message].hop >= 2)
    const to = first[wang] ? wang : relay >= 0 ? relay : actor
    return { message: first[to]!.message, to }
  }
  return highlightReceipt(world, topic, actor)
}

// These links navigate the existing example. They never modify its seed, rules,
// actor or progress in a separately saved experiment.
export function linkedDelivery(run: Inquiry, search: string): Delivery | null {
  const params = new URLSearchParams(search)
  if (params.get('story') !== 'trace') return null
  const scene = classAt(run, 'D', run.start.config.duration)
  const student = params.get('student')
  if (student !== null && /^\d{1,2}$/.test(student) && scene.first[+student]) {
    return { message: scene.first[+student]!.message, to: +student }
  }
  return featuredDelivery(scene, false)
}

export function routesFor({ world, topic, first }: Classroom, id: number) {
  const person = world.people[id]
  function route(m: Transmission | undefined) {
    if (!m) return null
    const path = trace(world, m.id).path.map((message) => message.from)
    if (path.at(-1) !== id) path.push(id)
    return {
      message: m.id,
      path,
      tick: m.tick,
      signed: m.signed,
      pending: person.inbox.some((x) => x.id === m.id),
      text: m.text,
    }
  }
  const claims = world.messages.filter(
    (m) => m.topic === topic && m.side === 1 && m.to.includes(id) && world.messages[m.root].kind === 'claim',
  )
  const original = claims[0]
  const repeat = claims.find((m) => m.root === original.root && m.from !== original.from)
  const receipt = first[id]
  return {
    rumor: route(original),
    echo: route(repeat),
    reply: receipt ? route(world.messages[receipt.message]) : null,
  }
}
