import type { Activity } from './evolution.ts'
import { randomStream } from './random.ts'
import type { Config, Resident, World } from './types.ts'

export type Assignment = 'bundle' | 'independent'
export type Knowledge = { mode: Assignment; coverage: number } | { mode: 'manual'; audiences: number[][] }

export function validateKnowledge(value: Knowledge, population: number, activities: number): Knowledge {
  if (!activities) throw new Error('设置知情范围前请先添加活动')
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2)
    throw new Error('请检查知情范围字段')
  const { mode } = value
  if (mode === 'bundle' || mode === 'independent') {
    const { coverage } = value
    if (!Number.isFinite(coverage) || coverage < 0 || coverage > 1)
      throw new Error('知情比例需介于 0 和 1 之间')
    return { mode, coverage }
  }
  if (value.mode !== 'manual' || !Array.isArray(value.audiences) || value.audiences.length !== activities)
    throw new Error('每项活动都需要一份知情名单')
  const audiences = Array.from(value.audiences, (ids) => {
    if (
      !Array.isArray(ids) ||
      ids.length > population ||
      new Set(ids).size !== ids.length ||
      Array.from(ids).some((id) => !Number.isInteger(id) || id < 0 || id >= population)
    )
      throw new Error('知情名单中的居民编号重复或无效')
    return [...ids].sort((a, b) => a - b)
  })
  return { mode, audiences }
}

// A separate, deterministic shuffle per activity. Exposure does not consume
// population or decision randomness. All fractions are prefixes of one ordering.
function sample(seed: number, index: number, population: number, count: number): number[] {
  const ids = Array.from({ length: population }, (_, i) => i)
  if (count === population || count === 0) return ids.slice(0, count)
  const rand = randomStream((seed ^ 0xb5269a16 ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0)
  for (let i = population - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids.slice(0, count).sort((a, b) => a - b)
}

export function planAudience({
  seed,
  population,
  knowledge,
  agenda = [],
}: Pick<Config, 'seed' | 'population' | 'knowledge' | 'agenda'>): number[][] {
  if (knowledge?.mode === 'manual') return knowledge.audiences.map((ids) => [...ids])
  const count = Math.round((knowledge?.coverage ?? 1) * population)
  return agenda.map((_, index) =>
    sample(seed, knowledge?.mode === 'independent' ? index : 0, population, count),
  )
}

export function knows(resident: Resident, activity: Activity): boolean {
  return (
    resident.agenda?.some(
      (a) =>
        a.time === activity.time &&
        a.venue === activity.venue &&
        a.organizer === activity.organizer &&
        a.activity === activity.activity,
    ) ?? false
  )
}

// Observer only. Read actual prior knowledge, independent of the assignment plan.
export function rosters(world: World): number[][] {
  return (world.config.agenda ?? []).map((item) =>
    world.residents.filter((r) => knows(r, item)).map((r) => r.id),
  )
}
