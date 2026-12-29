import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { conditions, type Condition } from '../src/conditions.ts'
import { arms, type Arm } from '../src/core/batch.ts'
import type { World } from '../src/core/types.ts'

type OriginalArm = { distortion: number; reach: number; versions: number; cancellation: boolean }
type Historical = {
  seedCount: number
  runs: ({ seed: number } & Record<Arm, OriginalArm>)[]
  baseline: { mutation: number; cancellations: number; meanDistortion: number; meanReach: number }
  relaxed: { mutation: number; cancellations: number; meanDistortion: number; meanReach: number }
}
export async function reference() {
  const historical: Historical = JSON.parse(await readFile('benchmarks/v1/sensitivity.json', 'utf8'))
  const states: { seed: number; sha256: string }[] = JSON.parse(
    await readFile('benchmarks/v1/initial.json', 'utf8'),
  )
  const seeds = historical.runs.map((r) => r.seed)
  assert.deepEqual(
    seeds,
    Array.from({ length: 100 }, (_, i) => i),
  )
  assert.deepEqual(
    states.map((s) => s.seed),
    seeds,
  )
  const summarize = (arm: Arm) => {
    const hits = historical.runs.filter((row) => row[arm].cancellation).length
    assert.equal(hits, historical[arm].cancellations)
    return {
      ...historical[arm],
      hits,
      meanVersions: historical.runs.reduce((s, r) => s + r[arm].versions, 0) / seeds.length,
    }
  }
  return {
    seeds,
    states,
    baseline: summarize('baseline'),
    relaxed: summarize('relaxed'),
    runs: historical.runs,
  }
}
export function verifyInitial(w: World, ref: Awaited<ReturnType<typeof reference>>) {
  assert.equal(w.tick, 0)
  const state = JSON.stringify([w.config, w.residents, w.topics, w.messages])
  const digest = createHash('sha256').update(state).digest('hex')
  assert.equal(digest, ref.states[w.config.seed].sha256, '初始世界不符合历史基准，种子 ' + w.config.seed)
}

export const studyScenarios = conditions

export function validateDesign(condition: Condition, world: World) {
  assert.equal(world.config.population, 30)
  assert.equal(world.config.density, 0.14)
  assert.equal(world.config.duration, 12)
  assert.equal(world.config.startTime, '18:00')
  assert.equal(world.config.minutesPerTick, 10)
  assert.equal(world.rules.sharing, 0.82)
  assert.equal(world.rules.authority, 0.5)
  assert.equal(world.rules.maxHops, 8)
  assert.equal(world.topics.length, 1)
  assert.equal(world.topics[0].source, 0)
  assert.equal(world.rules.evolution.substitutions.length, 0)
  assert.deepEqual(world.rules.evolution.responses, ['取消', '推迟', '调整'])
  for (const [key, value] of Object.entries(world.rules.evolution.weights)) {
    assert.equal(value, condition.id === 'disabled' && key === 'consequence' ? 0 : 1)
  }
  const target = condition.phrase ?? '学校取消夜跑'
  assert.ok(!JSON.stringify(world).includes(target))
  assert.ok(!JSON.stringify(world.rules).includes('夜跑'))
  if (condition.id === 'primary') assert.ok(!JSON.stringify(world).includes('夜跑'))
}

export function verifyBranchRates(pair: Record<Arm, World>, ref: Awaited<ReturnType<typeof reference>>) {
  for (const k of arms) assert.equal(pair[k].rules.mutation, ref[k].mutation)
}
