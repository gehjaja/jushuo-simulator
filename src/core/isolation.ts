import type { Content } from './content.ts'
import { agenda, evolution, type Activity } from './evolution.ts'
import type { Message, Relation, Resident, Rules, Traits } from './types.ts'

export type Received = Content & { from: number; hop: number }
export type Beliefs = {
  id: number
  role: string
  mood: number
  traits: Traits
  contacts: Omit<Relation, 'initialTrust'>[]
  prior: { message: Received; confidence: number } | null
  rules: Rules
  entropy: number
  agenda?: Activity[]
}

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

function receive(m: Message): Received {
  const { event, time, location, impact, modifiers, text, from, hop } = m
  return { event, time, location, impact, modifiers: [...modifiers], text, from, hop }
}

// This is the sole boundary shared by deterministic decisions and optional model calls.
// Reconstruct each permitted field so future engine fields cannot leak via object spreads.
export function project(
  batch: Message[],
  resident: Resident,
  previous: Message | undefined,
  policy: Rules,
  entropy: number,
) {
  const topic = batch[0]?.topic
  if (
    !batch.length ||
    batch.some((m) => m.to !== resident.id || m.topic !== topic || !resident.inbox.includes(m.id))
  ) {
    throw new Error('收件箱归属错误')
  }
  const memory = resident.beliefs[topic]
  if (
    previous?.id !== memory?.message ||
    (previous && (previous.to !== resident.id || previous.topic !== topic))
  ) {
    throw new Error('记忆归属错误')
  }
  const {
    extraversion,
    skepticism,
    conformity,
    honesty,
    emotion,
    memory: retention,
    interest,
  } = resident.traits
  const { sharing, mutation, authority, maxHops } = policy
  const beliefs: Beliefs = {
    id: resident.id,
    role: resident.role,
    mood: resident.mood,
    entropy,
    traits: { extraversion, skepticism, conformity, honesty, emotion, memory: retention, interest },
    contacts: resident.relations.map(({ to, kind, trust, authority }) => ({ to, kind, trust, authority })),
    prior: previous ? { message: receive(previous), confidence: memory.confidence } : null,
    rules: { sharing, mutation, authority, maxHops, evolution: evolution(policy.evolution) },
    ...(resident.agenda ? { agenda: agenda(resident.agenda) } : {}),
  }
  return freeze({ inbox: batch.map(receive), beliefs })
}
