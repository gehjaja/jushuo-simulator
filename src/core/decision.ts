import { rewrite, variantKey, type Content, type Mutation } from './content.ts'
import { randomStream, unit } from './random.ts'
import type { Beliefs, Received } from './isolation.ts'
import type { Action, Evidence, Trial } from './types.ts'

export type Decision = {
  pick: number
  keepPrior: boolean
  mood: number
  confidence: number
  trustDelta: number
  action: Action
  reason: string
  to: number[]
  payload: Content
  mutation: Mutation | null
  evidence: Evidence
}

// No engine instance, ground truth, population, clock or other resident can be read here.
export function decide(inbox: Received[], beliefs: Beliefs): Decision {
  const { id, rules, traits: t, contacts, prior } = beliefs
  const random = randomStream(beliefs.entropy)
  const keys = inbox.map(variantKey)
  const scores = inbox.map((message, i) => {
    if (message.from === id && message.hop === 0) return 1
    const link = contacts.find((edge) => edge.to === message.from)
    const support = keys.filter((key) => key === keys[i]).length - 1
    return unit(
      0.24 +
        0.56 * (link?.trust ?? 0.48) -
        0.18 * t.skepticism +
        0.36 * rules.authority * t.conformity * (link?.authority ?? 0.32) +
        Math.min(0.16, support * 0.1) * t.conformity -
        0.035 * message.modifiers.length,
    )
  })
  const pick = scores.indexOf(Math.max(...scores))
  const m = inbox[pick]
  const isSource = m.hop === 0
  const conflict = (prior && variantKey(prior.message) !== keys[pick]) || new Set(keys).size > 1
  const keepPrior = !!prior && prior.confidence + 0.04 * t.memory >= scores[pick]
  const confidence = unit(
    (keepPrior ? prior.confidence : scores[pick]) + (conflict ? -0.12 * t.skepticism : prior ? 0.04 : 0),
  )
  const mood = unit(0.72 * beliefs.mood + 0.34 * t.emotion + 0.04 * m.modifiers.length + (conflict ? 0.1 : 0))
  const trustDelta = isSource ? 0 : conflict ? -0.075 : confidence < 0.42 ? -0.025 : 0.018
  const sender = contacts.find((link) => link.to === m.from)
  const evidence: Evidence = {
    trust: sender?.trust ?? null,
    authority: sender?.authority ?? null,
    conflict,
    keepPrior,
    trials: [],
  }
  function trial(kind: Trial['kind'], probability: number) {
    const draw = random()
    evidence.trials.push({ kind, probability, draw })
    return draw < probability
  }
  const { event, time, location, impact, modifiers, text } = m
  const base = {
    pick,
    keepPrior,
    confidence,
    mood,
    trustDelta,
    to: [],
    mutation: null,
    evidence,
    payload: { event, time, location, impact, modifiers: [...modifiers], text },
  }
  const stop = (action: Action, reason: string): Decision => ({ ...base, action, reason })
  if (prior)
    return stop(
      conflict ? 'doubt' : 'stop',
      conflict ? '不同说法相互矛盾，暂停传播' : '已处理过这条消息，避免重复传播',
    )
  if (m.hop >= rules.maxHops) return stop('stop', '达到传播跳数上限')
  const doubt = unit(0.36 * t.skepticism + 0.32 * (0.52 - confidence) + (conflict ? 0.23 : 0) - 0.055)
  if (!isSource && trial('doubt', doubt)) {
    return {
      ...stop('doubt', conflict ? '收到不同版本，需要进一步核实' : '对消息来源持保留态度'),
      trustDelta: -0.055,
    }
  }
  const share = unit(
    rules.sharing * (0.5 + 0.55 * t.extraversion + 0.35 * confidence + 0.24 * mood + 0.025 * t.interest),
  )
  if (!rules.sharing || (!isSource && !trial('sharing', share))) return stop('hide', '决定保留消息，不再转发')

  const senders = new Set(inbox.map((item) => item.from))
  const limit = isSource ? 4 : 1 + Math.round(1.6 * t.extraversion + 0.75 * mood)
  const to = contacts
    .filter((c) => !senders.has(c.to) && c.kind !== '敌对')
    .map((c) => ({ to: c.to, weight: c.trust + 0.65 * random() }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map((c) => c.to)
  if (!to.length) return stop('stop', '没有可继续传递的联系人')

  const edit = unit(rules.mutation * (0.34 + 0.76 * (1 - t.honesty) + 0.56 * mood + 0.04 * t.interest))
  if (!isSource && trial('mutation', edit)) {
    const { type, content, selection } = rewrite(m, random(), rules.evolution, beliefs.agenda)
    evidence.evolution = selection
    if (!type) return { ...base, action: 'forward', reason: selection.detail, to }
    return { ...base, action: 'edit', reason: type, to, payload: content, mutation: type }
  }
  return { ...base, action: 'forward', reason: isSource ? '向联系人发布原始信息' : '采信来源，原样转发', to }
}
