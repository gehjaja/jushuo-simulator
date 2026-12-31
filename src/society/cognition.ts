import { localSeed, randomStream, round, unit } from '../core/random.ts'
import { promptFor } from './scenarios.ts'
import type { Citizen, Contact, Mind, Policy, Reading, Review, Speech } from './types.ts'

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
export function copyReading({
  id,
  from,
  topic,
  kind,
  side,
  text,
  source,
  hop,
  tick,
  quality,
  signed,
  asOf,
  transfer,
}: Reading): Reading {
  return {
    id,
    from,
    topic,
    kind,
    side,
    text,
    source,
    hop,
    tick,
    quality,
    signed,
    ...(transfer ? { transfer } : {}),
    ...(asOf === undefined ? {} : { asOf }),
  }
}
function copyMind(m: Mind): Mind {
  const {
    belief,
    expectation,
    act,
    reason,
    voices,
    sources,
    assumed,
    heard,
    term,
    desire,
    lastCheck,
    peerCount,
    score,
    threshold,
  } = m
  return {
    prompt: promptFor(m.prompt),
    belief,
    expectation,
    act,
    reason,
    voices,
    sources,
    assumed,
    heard,
    term,
    desire,
    lastCheck,
    peerCount,
    score,
    threshold,
    used: [...m.used],
    sent: [...m.sent],
  }
}
// The two inputs are rebuilt from local records only. No global facts, clock entropy
// for other actors, message graph, private positions, or remote beliefs are shared.
export function viewOf(person: Citizen, policy: Policy, tick: number, entropy: number) {
  const { id, mood, traits, neighborhood, interest } = person
  const { extraversion, skepticism, conformity, honesty, emotion, memory: recall } = traits
  const { pressure, sharing, checking, mutation, capacity, resources, countVoices } = policy
  const contacts = person.contacts.map(
    ({ id, name, trust, initial, kind, allied, excluded, interest, affinity, prestige }) => ({
      id,
      name,
      trust,
      initial,
      kind,
      allied,
      excluded,
      interest,
      affinity,
      prestige,
    }),
  )
  const signals = person.signals
    .filter((s) => person.minds[s.topic]?.prompt.claim)
    .map(({ from, topic, act, term }) => ({ from, topic, act, term }))
  const beliefs = {
    id,
    neighborhood,
    interest,
    mood,
    tick,
    entropy,
    roster: [...person.roster],
    barred: [...person.barred],
    penalties: [...person.penalties],
    traits: {
      extraversion,
      skepticism,
      conformity,
      honesty,
      emotion,
      interest: traits.interest,
      memory: recall,
    },
    rules: {
      pressure,
      sharing,
      checking,
      mutation,
      capacity,
      resources,
      countVoices,
      peerEvidence: policy.peerEvidence ?? 'both',
    },
    contacts,
    signals,
    memory: person.memory.map(copyReading),
    minds: person.minds.filter((m) => m.prompt.claim).map(copyMind),
  }
  return freeze({ inbox: person.inbox.map(copyReading), beliefs })
}
export type Beliefs = ReturnType<typeof viewOf>['beliefs']
export function credibility(m: Reading, contacts: Contact[], skepticism: number, tick: number) {
  if (m.kind === 'lost') return 0
  const sender = contacts.find((c) => c.id === m.from)
  const trust = sender?.trust ?? (m.from < 0 ? 0.91 : 0.44)
  const weight = m.signed ? 1 : trust * 0.65 + (sender?.prestige ?? 0.33) * 0.17 + 0.18
  const decay = m.signed ? 1 : Math.pow(0.93, Math.max(0, tick - m.tick - 1))
  return unit(m.quality * weight * decay * (m.signed ? 1 : 1 - 0.48 * skepticism))
}

// Recognizable copies of an origin cast a single vote. Unknown lineages
// contribute weakly, without claiming additional verified sources.
export function weigh(
  memory: Reading[],
  contacts: Contact[],
  skepticism: number,
  tick: number,
  countVoices = false,
) {
  const bySource = new Map<number | null, { weight: number; side: number }>()
  const voices = new Set<number>()
  const known = new Set<number>()
  let certified = 0
  for (const m of memory) {
    if (!m.side) continue
    voices.add(m.from)
    const quality = credibility(m, contacts, skepticism, tick)
    if (m.source !== null) known.add(m.source)
    const key = countVoices && !m.signed ? m.from : m.source
    const weight = quality * (key === null ? 0.5 : 1)
    const prev = bySource.get(key)
    if (!prev || prev.weight <= weight) bySource.set(key, { weight, side: m.side })
    if (m.signed) certified = m.side
  }
  const assumed = bySource.size - Number(bySource.has(null))
  const evidence = [...bySource.values()].reduce((s, e) => s + e.side * e.weight, 0)
  return { evidence: round(evidence), sources: known.size, assumed, voices: voices.size, certified }
}

type Cue = { from: number; value: number } & ({ via: 'speech'; message: number } | { via: 'action' })

// The observer may inspect this same calculation after a decision. Values are
// the resident's estimates, never readings of the sender's private beliefs.
export function peerCues(topic: number, letters: Reading[], b: Beliefs) {
  const voices = new Map<number, Cue>()
  // This intervention affects only the inferred opinions of others. Keeping
  // the same readings is essential for the private evidence comparison.
  const channel = b.rules.peerEvidence
  // A copy of my own public post is a memory, not an observation of another person.
  if (channel === 'both' || channel === 'speech') {
    for (const message of letters)
      if (message.topic === topic && message.side && message.from >= 0 && message.from !== b.id)
        voices.set(message.from, {
          from: message.from,
          via: 'speech',
          message: message.id,
          value: message.side === 1 ? 0.94 : 0.06,
        })
  }
  if (channel === 'both' || channel === 'actions') {
    for (const observation of b.signals)
      if (observation.topic === topic && observation.from !== b.id)
        voices.set(observation.from, {
          from: observation.from,
          via: 'action',
          value: observation.act ? 0.97 : 0.03,
        })
  }
  return [...voices.values()]
}

function localEstimate(m: Mind, letters: Reading[], b: Beliefs) {
  const { traits: t } = b
  const peer = b.signals.filter((s) => s.topic === m.prompt.id && s.from !== b.id)
  const voices = peerCues(m.prompt.id, letters, b)
  let norm = 0.5
  if (voices.length) {
    const sample = (voices.reduce((s, v) => s + v.value, 0) + 0.22) / (voices.length + 0.44)
    norm = 0.18 * m.expectation + 0.82 * sample
  } else if (m.heard) norm = 0.5 + (m.expectation - 0.5) * 0.7
  const usage = letters.filter((l) => l.side !== 0 && l.from >= 0 && l.from !== b.id && !l.signed)
  const term =
    m.term === null
      ? null
      : unit(
          0.6 * m.term +
            0.25 * (peer.length ? peer.reduce((s, p) => s + (p.term ?? 0.5), 0) / peer.length : m.term) +
            0.15 * (usage.length ? usage.filter((l) => l.side === 1).length / usage.length : m.term),
        )
  const {
    sources,
    assumed,
    voices: senders,
    certified,
    evidence,
  } = weigh(letters, b.contacts, t.skepticism, b.tick, b.rules.countVoices)
  const bias = m.prompt.mechanism === 'join' ? -1.85 : -0.74 - t.skepticism * 0.52
  const logOdds = bias + 1.52 * evidence + (term === null ? 0 : (term - 0.5) * 4.4)
  const informed = letters.some((l) => l.side !== 0)
  const posterior = certified
    ? certified === 1
      ? 0.985
      : 0.015
    : informed
      ? 1 / (1 + Math.exp(-logOdds))
      : m.heard
        ? m.belief * 0.63 + 0.5 * 0.37
        : 0.5
  const prior = m.prompt.mechanism === 'join' && !informed ? 0.06 : posterior
  return {
    belief: unit(prior),
    expectation: unit(norm),
    term,
    voices: senders,
    sources,
    assumed,
    peerCount: voices.length,
    certified,
  }
}

export function chooseAction(m: Mind, b: Beliefs, certified: number) {
  const { traits: t, rules } = b
  const social = rules.pressure * (0.52 + 0.45 * t.conformity) * (certified ? 0.24 : 1)
  const norm = m.expectation
  const p = m.belief
  let score = p * (1 - social) + norm * social
  let threshold = 0.37 + 0.2 * t.skepticism + 0.05 * t.honesty
  let motive = norm > p && score >= threshold ? '跟随身边人的选择' : '按个人判断'
  if (rules.peerEvidence === 'none' || (rules.peerEvidence === 'actions' && !m.peerCount))
    motive = '结合私人判断与既有预期'
  if (rules.peerEvidence === 'speech' && norm > p && score >= threshold)
    motive = m.peerCount ? '参考他人的发言' : '结合私人判断与既有预期'
  switch (m.prompt.mechanism) {
    case 'vote': {
      const chance = unit((1 - p) * (0.13 + norm * 0.24 * rules.pressure))
      score = 1 - chance
      threshold = 0.77 + 0.24 * t.interest - 0.06 * t.conformity
      motive = '估计自己一票可能改变结果的机会为 ' + Math.round(100 * chance) + '%'
      break
    }
    case 'join': {
      const peers = b.signals.filter((s) => s.topic === m.prompt.id)
      const joined = peers.filter((s) => s.act).length
      const support = joined ? 0.32 + (0.3 * joined) / peers.length : 0
      score = m.act ? 1 : 0.24 * m.desire + 0.13 * p + 0.24 * norm + rules.pressure * support
      threshold = 0.39 + 0.21 * t.skepticism + 0.1 * (1 - t.extraversion)
      motive = m.act
        ? '保留报名名额'
        : score >= threshold
          ? '参加意愿与身边的报名信号足够强'
          : '想参加，还在等待别人先报名'
      break
    }
    case 'commons':
      score = 0.4 * p + 0.23 * norm + 0.42 * t.interest + 0.29 * (1 - rules.resources / 2)
      threshold = 0.56 + 0.18 * t.honesty
      motive = score >= threshold ? '优先保障自己的储备' : '按当前需求领取'
      break
    case 'meaning':
      score = 0.17 * p + 0.62 * (m.term ?? 0.5) + 0.21 * norm
      threshold = 0.5
      motive = (m.term ?? 0.5) >= 0.5 ? '更倾向把“开放”理解为直接入场' : '更倾向把“开放”理解为开放预约'
      break
  }
  const act = score >= threshold
  const reason = (certified ? '已核对记录，' : '') + motive + '，选择' + (act ? m.prompt.yes : m.prompt.no)
  return { score: unit(score), threshold: unit(threshold), act, reason }
}

function react(inbox: Reading[], memory: Reading[], b: Beliefs) {
  const reviews: Review[] = []
  const review = (m: Reading, reaction: Review['reaction'], proof?: number) => {
    reviews.push({
      message: m.id,
      actor: b.id,
      tick: b.tick,
      credibility: credibility(m, b.contacts, b.traits.skepticism, b.tick),
      reaction,
      ...(proof === undefined ? {} : { proof }),
    })
  }
  const all = [...memory, ...inbox]
  for (const m of inbox) {
    const q = credibility(m, b.contacts, b.traits.skepticism, b.tick)
    if (m.kind === 'lost') review(m, '缺档')
    else if (!m.side) review(m, '质疑')
    else if (m.signed) review(m, '核实')
    else review(m, q < 0.21 ? '质疑' : q < 0.45 ? '存疑' : '支持')
  }
  // Signed receipts validate claims actually seen, including a claim that
  // arrives after verification. A local memory limit bounds retrospective checks.
  for (const m of all) {
    if (!m.side || m.signed) continue
    const proof = all.findLast(
      (v) =>
        v.topic === m.topic &&
        v.signed &&
        (v.asOf === undefined || v.asOf === m.tick) &&
        (inbox.includes(m) || inbox.includes(v)),
    )
    if (proof) review(m, proof.side === m.side ? '核实' : '证伪', proof.id)
  }
  return reviews
}

function retell(m: Mind, b: Beliefs, letters: Reading[], roll: () => number): Speech | null {
  const t = b.traits
  const latest = letters
    .filter(
      (r) =>
        r.side !== 0 && r.transfer !== 'private' && r.from !== b.id && r.hop < 9 && !m.sent.includes(r.id),
    )
    .sort((x, y) => Number(y.signed) - Number(x.signed) || y.tick - x.tick || y.quality - x.quality)[0]
  if (!latest) return null
  const recipients = b.contacts
    .filter((c) => !c.excluded && c.id !== latest.from && c.id !== latest.source)
    .map((c) => ({
      id: c.id,
      weight: c.trust + (c.allied ? 0.27 : 0) + (b.roster.includes(c.id) ? 0.15 : 0) + roll() * 0.58,
    }))
    .sort((x, y) => y.weight - x.weight)
    .slice(0, 1 + Math.round(t.extraversion * 1.9))
    .map((c) => c.id)
  if (!recipients.length) return null
  const chance = b.rules.sharing * (0.45 + 0.6 * t.extraversion + 0.2 * b.mood + (latest.signed ? 0.55 : 0))
  if (roll() >= chance) return null
  const base = { topic: m.prompt.id, parent: latest.id, to: recipients, cite: latest.signed || roll() < 0.59 }
  if (!latest.signed && roll() < t.skepticism * 0.45)
    return {
      ...base,
      kind: 'challenge',
      side: 0,
      text: '这件事有记录可以核实吗？',
      quality: 0.45,
      change: '提出质疑',
    }
  const edit = !latest.signed && roll() < b.rules.mutation * (1.38 - t.honesty * 0.75)
  if (edit) {
    const negate = roll() < 0.24
    const side = negate ? (latest.side === 1 ? -1 : 1) : latest.side
    const amplify = !negate && roll() < 0.55
    const text = negate
      ? (side === 1 ? '我听到的却是，' : '有人说不是真的，') + m.prompt.claim
      : amplify
        ? '大家都在说，' + latest.text
        : '据说，' + latest.text
    return {
      ...base,
      kind: 'edit',
      text: text.slice(0, 320),
      side,
      quality: unit(latest.quality + (amplify ? 0.12 : -0.08)),
      change: negate ? '反转说法' : amplify ? '夸大共识' : '添加传闻限定',
    }
  }
  return {
    ...base,
    kind: 'share',
    text: latest.text,
    side: latest.side,
    quality: latest.signed ? latest.quality : unit(latest.quality * 0.94),
    change: '原样转述',
  }
}

// No actor can query the registry, global state or another person here.
export function decide(inbox: Reading[], beliefs: Beliefs) {
  const b = beliefs
  const roll = randomStream(b.entropy)
  // An old, dated receipt remains part of personal memory. It is not a
  // certificate for today's registration count or resource level.
  const age = (m: Reading) =>
    m.signed && m.asOf !== undefined && m.asOf < b.tick - 1 ? { ...m, signed: false, quality: 0.23 } : m
  const earlier = b.memory.map(age)
  inbox = inbox.map(age)
  const reviews = react(inbox, earlier, b)
  const memory = [...earlier, ...inbox].slice(-b.rules.capacity)
  const speak: Speech[] = []
  const checks: { topic: number; message: number }[] = []
  const minds = b.minds.map((prev) => {
    const topic = prev.prompt.id
    const letters = memory.filter((m) => m.topic === topic)
    const received = inbox.filter((m) => m.topic === topic)
    const { certified, ...state } = localEstimate(prev, letters, b)
    const mind: Mind = {
      ...prev,
      ...state,
      heard: prev.heard + received.length,
      used: letters.map((m) => m.id),
      sent: prev.sent.filter((id) => letters.some((m) => m.id === id)),
    }
    const action = chooseAction(mind, b, certified)
    const speech = retell(mind, b, letters, roll)
    if (speech) {
      speak.push(speech)
      mind.sent.push(speech.parent!)
    }
    // Checking is a private act. Use a dedicated stream so the decision is
    // not coupled to the number of random draws used when composing a reply.
    const verify = randomStream(localSeed(b.entropy, topic, 1, b.tick))
    const unconfirmed = letters.findLast((r) => r.side !== 0 && !r.signed)
    const curiosity = b.rules.checking * (0.5 + b.traits.skepticism)
    if (!certified && unconfirmed && b.tick - mind.lastCheck >= 3 && verify() < curiosity) {
      checks.push({ topic, message: unconfirmed.id })
      mind.lastCheck = b.tick
    }
    return { ...mind, ...action }
  })
  const mood = unit(
    0.81 * b.mood + 0.16 * b.traits.emotion + 0.07 * Number(reviews.some((r) => r.reaction === '证伪')),
  )
  return { minds, memory, reviews, speak, checks, mood }
}
