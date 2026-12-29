import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import reference from '../benchmarks/v2/endpoints.json' with { type: 'json' }
import { arms, type Arm } from '../src/core/batch.ts'
import { replay } from '../src/core/snapshot.ts'
import { planAudience, rosters } from '../src/core/knowledge.ts'
import { validateRules } from '../src/core/world.ts'
import type { World } from '../src/core/types.ts'
import { cellKey, type Cell, type Design } from '../src/coverage.ts'
import type { Sample } from '../src/coverage-run.ts'

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export function trajectory({ format, config, ...history }: World) {
  return hash(history)
}

// Claims, causal parent links and terminal memory are retained even for misses.
// Traces identical across exposure conditions are stored once per seed.
function compact(w: World) {
  return {
    messages: w.messages.map(
      (m) => [m.tick, m.from, m.to, m.parent, m.mutation, m.time, m.location, m.impact] as const,
    ),
    memory: w.residents.map((r) => r.beliefs[0]?.message ?? null),
    considered: w.log
      .filter((e) => e.evidence?.evolution?.pool.some((r) => r.id === 'consequence'))
      .map((e) => e.selected),
  }
}
type Trace = ReturnType<typeof compact>
type Evidence = { trace: number; without: number | null; digest?: string }
type Condition = { audiences: number[][] } & Record<Arm, Evidence>
export type SeedProof = {
  group: string
  seed: number
  population: string
  traces: Trace[]
  cells: Record<string, Condition>
}

export function proofBuilder(group: string, seed: number, design: Design) {
  const proof: SeedProof = { group, seed, population: '', traces: [], cells: {} }
  const versions = new Map<string, number>()
  function intern(world: World) {
    const value = compact(world)
    const key = JSON.stringify(value)
    const previous = versions.get(key)
    if (previous !== undefined) return previous
    const id = proof.traces.length
    proof.traces.push(value)
    versions.set(key, id)
    return id
  }
  const initialRule = validateRules(design.spec.rules ?? {})
  const expectedRules = {
    baseline: initialRule,
    relaxed: { ...initialRule, mutation: design.spec.mutationB },
  }
  function verify(w: World, arm: Arm) {
    assert.equal(w.tick, design.spec.config.duration)
    assert.equal(w.config.seed, seed)
    assert.deepEqual(w.rules, expectedRules[arm])
    assert.ok(w.commands.every((c) => c.tick === 0 && (c.kind === 'inject' || c.kind === 'rules')))
    const before = replay(w, 0)
    assert.deepEqual(before.topics, [{ ...design.spec.event, id: 0, tick: 0, source: design.spec.source }])
    const fingerprint = hash(before.residents.map(({ agenda, ...person }) => person))
    if (!proof.population) proof.population = fingerprint
    else assert.equal(proof.population, fingerprint, '初始居民或关系不一致')
    assert.deepEqual(rosters(before), planAudience(w.config))
    assert.deepEqual(rosters(before), rosters(w))
  }

  function add(cell: Cell, sample: Sample) {
    const { pair } = sample
    assert.deepEqual(pair.baseline.config, pair.relaxed.config)
    const audiences = rosters(pair.baseline)
    assert.ok(
      audiences.every(
        (ids) => ids.length === Math.round((pair.baseline.config.population * cell.percent) / 100),
      ),
    )
    function collect(arm: Arm): Evidence {
      const world = pair[arm]
      verify(world, arm)
      const { counter, counts } = sample[arm]
      if (counter) {
        verify(counter, arm)
        const expected = audiences.map((ids, i) =>
          i === design.focus ? ids.filter((id) => id !== counts.actor) : ids,
        )
        assert.deepEqual(rosters(counter), expected)
        assert.deepEqual(counter.commands, world.commands)
        assert.notEqual(counts.alternate, counts.actor)
      }
      const entry: Evidence = { trace: intern(world), without: counter ? intern(counter) : null }
      if (group === 'repeat' && (cell.percent === 0 || cell.percent === 100)) {
        const historical = reference[cell.percent === 0 ? 'primary' : 'agenda'].seeds[seed]
        assert.equal(seed, historical.seed)
        entry.digest = trajectory(world)
        assert.equal(entry.digest, historical[arm], '端点与 v2 不同 · 种子 ' + seed + ' · ' + arm)
      }
      return entry
    }
    const records = Object.fromEntries(arms.map((arm) => [arm, collect(arm)])) as Record<Arm, Evidence>
    proof.cells[cellKey(cell)] = { audiences, ...records }
  }
  return { add, proof }
}
