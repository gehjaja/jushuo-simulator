import { inRange } from '../core/world.ts'
import { copyReading } from './cognition.ts'
import { promptFor } from './scenarios.ts'
import type { Reading, Society, Speech, Transfer, Transmission } from './types.ts'

export function trace(world: Society, id: number) {
  let m = world.messages[inRange(id, 0, world.messages.length - 1)]
  const path: Transmission[] = [m]
  while (m.parent !== null) {
    m = world.messages[m.parent]
    path.unshift(m)
  }
  const ids = new Set(path.map((r) => r.id))
  const reviews = world.reviews.filter((r) => ids.has(r.message))
  const replies = world.messages.filter(
    (r) =>
      (r.reference !== null && ids.has(r.reference)) ||
      (r.kind === 'challenge' && r.parent !== null && ids.has(r.parent)),
  )
  const children = world.messages.filter((r) => r.parent === id)
  return { path, reviews, replies, children }
}

// External ledger counts actual senders and known original authors. Neither this
// table nor the message graph is available to a resident at decision time.
export function provenance(w: Society, id: number, topic: number) {
  const letters = w.messages.filter((m) => m.topic === topic && m.side !== 0 && m.to.includes(id))
  const sources = new Map<number, Set<number>>()
  for (const m of letters)
    if (m.origin !== null) {
      const spoke = sources.get(m.origin) ?? new Set<number>()
      spoke.add(m.from)
      sources.set(m.origin, spoke)
    }
  const echoes = [...sources]
    .map(([origin, senders]) => ({ origin, senders: [...senders] }))
    .sort((a, b) => b.senders.length - a.senders.length)
  return {
    senders: new Set(letters.map((l) => l.from)).size,
    origins: sources.size,
    largestEcho: echoes[0]?.senders.length ?? 0,
    receipts: letters.length,
    missing: letters.filter((l) => l.origin === null).length,
    echoes,
  }
}

export function authorName(w: Society, id: number | null) {
  if (id === null || id === -3) return '来源已丢失'
  if (id === -2) return '核验机构'
  if (id === -1) return '公共档案'
  return w.people[id].name
}

// All functions below append to a new tick's private draft, never to the caller's world.
function deliver(w: Society, m: Transmission) {
  w.messages.push(m)
  for (const id of m.to) {
    const person = w.people[id]
    const mind = person.minds[m.topic]
    if (!mind.prompt.claim) {
      person.minds = person.minds.slice()
      person.minds[m.topic] = { ...mind, prompt: promptFor(w.issues[m.topic]) }
    }
    person.inbox.push(copyReading(m))
  }
  return m.id
}

export function transmit(w: Society, from: number, s: Speech, broadcast = false) {
  const id = w.messages.length
  const prior = s.parent === null ? null : w.messages[s.parent]
  // Apply the same restrictions to automatic relays and explicit player moves.
  // Only this receipt is affected, never a second inquiry or a public bulletin.
  if (prior?.transfer === 'private') return
  const oral = prior?.transfer === 'oral' && s.kind === 'share'
  const signed =
    !!prior?.signed && !oral && s.kind === 'share' && s.text === prior.text && s.side === prior.side
  const source = prior ? (s.cite ? prior.source : null) : from
  const to = s.to.filter((p) => broadcast || !w.people[p].contacts.some((c) => c.id === from && c.excluded))
  const message: Transmission = {
    id,
    from,
    to,
    topic: s.topic,
    tick: w.tick,
    kind: s.kind,
    side: s.side,
    text: s.text,
    quality: s.quality,
    origin: prior ? prior.origin : from,
    source,
    hop: prior ? prior.hop + 1 : 0,
    signed,
    root: prior?.root ?? id,
    parent: s.parent,
    reference: null,
    change: oral ? '口述回执，未附签名' : s.change,
    ...(signed && prior?.asOf !== undefined ? { asOf: prior.asOf } : {}),
  }
  if (to.length) deliver(w, message)
}
export function announce(
  w: Society,
  from: number,
  topic: number,
  side: -1 | 1,
  text: string,
  to: number[],
  quality = 0.72,
) {
  transmit(
    w,
    from,
    { topic, parent: null, kind: 'claim', side, to, text, quality, change: '首次陈述', cite: true },
    true,
  )
}

export function official(
  w: Society,
  topic: number,
  to: number[],
  kind: 'public' | 'agency' | 'check',
  reference: number | null = null,
  transfer?: Transfer,
) {
  const issue = w.issues[topic]
  const available = issue.onFile
  if (!available && kind !== 'check') return
  const id = w.messages.length
  const source = available ? -1 : null
  const change = available
    ? kind === 'public'
      ? '公开原始记录'
      : kind === 'agency'
        ? '机构核验'
        : '查阅原始记录'
    : '查无原始记录'
  deliver(w, {
    id,
    from: kind === 'agency' ? -2 : -1,
    topic,
    tick: w.tick,
    to,
    kind: available ? kind : 'lost',
    source,
    origin: source,
    reference,
    change,
    side: available ? (issue.truth ? 1 : -1) : 0,
    quality: available ? 1 : 0,
    text: available ? issue.fact : change,
    parent: null,
    hop: 0,
    root: id,
    signed: available,
    ...(available && kind === 'check' && transfer ? { transfer } : {}),
    ...(available && (issue.mechanism === 'join' || issue.mechanism === 'commons') ? { asOf: w.tick } : {}),
  })
}

function forgetSource(r: Reading) {
  return { ...r, source: null, signed: false, quality: Math.min(0.59, r.quality) }
}

export function erase(w: Society, topic: number) {
  const issue = w.issues[topic]
  if (!issue.onFile) throw new Error('原始记录已经删除')
  w.issues[topic] = { ...issue, onFile: false, erased: w.tick, fact: '原始记录已删除' }
  // Retain only a tombstone for a missing original. Derivatives remain readable
  // but their attribution and any mark of verification are lost.
  w.messages = w.messages.map((m) => {
    if (m.topic !== topic) return m
    const copy = { ...m, ...forgetSource(m), origin: null }
    if (m.parent !== null) return copy
    return {
      ...copy,
      kind: 'lost',
      from: -3,
      side: 0,
      quality: 0,
      text: '原始记录已删除',
      change: '原始记录已删除',
      to: [],
    }
  })
  for (const p of w.people) {
    const scrub = (r: Reading) => (r.topic === topic ? forgetSource(r) : r)
    p.memory = p.memory.map(scrub)
    p.inbox = p.inbox.map(scrub)
    p.minds = p.minds.map((m) =>
      m.prompt.id === topic ? { ...m, sources: 0, assumed: w.rules.countVoices ? m.voices : 0 } : m,
    )
  }
  w.events.push({ tick: w.tick, kind: '档案删除', topic, text: '原始记录与来源已删除，个人仍保留听到的内容' })
}

export function notifyPolicy(w: Society, topic: number, channels: 'both' | 'public' | 'agency' = 'both') {
  if (!w.issues[topic].onFile) return
  if (w.rules.open && channels !== 'agency')
    official(
      w,
      topic,
      w.people.map((p) => p.id),
      'public',
    )
  if (w.rules.institution && channels !== 'public') {
    // Periodic briefings to nominees with the most local votes, rotating ties.
    const votes = w.people.map(() => 0)
    for (const p of w.people) if (p.delegate !== null) votes[p.delegate]++
    const offset = (w.tick + w.config.seed) % w.people.length
    const ranking = w.people
      .map((p) => ({ id: p.id, votes: votes[p.id], tie: (p.id + offset) % w.people.length }))
      .sort((a, b) => b.votes - a.votes || a.tie - b.tie)
    const to = ranking.slice(0, Math.ceil(w.people.length * 0.12)).map((p) => p.id)
    official(w, topic, to, 'agency')
  }
}
