// Standalone audit of archived deliveries. No simulator, observer, RNG or
// statistics functions are imported at runtime.
import { strict as assert } from 'node:assert'
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { createGunzip } from 'node:zlib'
import type { World } from '../src/core/types.ts'
import type { Counts, Design } from '../src/coverage.ts'
import type { CellSummary } from '../src/coverage-stats.ts'
import type { KnowledgeSummary } from '../src/coverage-run.ts'
import type { SeedProof } from './knowledge-proof.ts'

const arms = ['baseline', 'relaxed'] as const
const stages = [
  'received',
  'relayed',
  'retained',
  'unawareReceived',
  'unawareRelayed',
  'unawareRetained',
] as const
const checks = ['expanded', 'considered', 'inferred', ...stages] as const
type Evidence = SeedProof['traces'][number]
const expected = [
  'shared-0',
  ...[20, 40, 50, 60, 80].flatMap((p) => ['bundle-' + p, 'independent-' + p]),
  'shared-100',
]
const close = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-12, `${x} 与 ${y} 不一致`)

function verifyTrace(trace: Evidence, lists: number[][], { spec, claim, focus }: Design): Counts {
  const { messages, memory, considered } = trace
  assert.equal(memory.length, spec.config.population)
  assert.deepEqual(messages[0], [
    0,
    spec.source,
    spec.source,
    null,
    null,
    spec.event.time,
    spec.event.location,
    spec.event.impact,
  ])
  assert.notEqual(spec.event.impact, claim)
  const recipients = new Set<number>(),
    relays = new Set<number>(),
    kept = new Set<number>()
  const valid = (id: number) => Number.isInteger(id) && id >= 0 && id < memory.length
  let first: number | null = null,
    inferred = false,
    expanded = false
  const responses = spec.rules?.evolution.responses ?? ['取消', '推迟', '调整']
  const possible = (parent: number) => {
    const [, , actor, , , time, location] = messages[parent]
    return spec.config.agenda!.filter(
      (item, i) => lists[i].includes(actor) && item.time === time && location.startsWith(item.venue),
    )
  }
  for (const id of considered) assert.ok(possible(id).length > 0)
  for (let id = 1; id < messages.length; id++) {
    const [time, from, to, parent, mutation, , , impact] = messages[id]
    assert.ok(valid(from) && valid(to) && from !== to)
    assert.ok(parent !== null && parent >= 0 && parent < id)
    const prior = messages[parent]
    assert.equal(prior[2], from)
    assert.equal(time, prior[0] + 1)
    assert.ok(time <= spec.config.duration)
    const prev = messages[id - 1]
    assert.ok(time > prev[0] || (time === prev[0] && from >= prev[1]))
    if (mutation === '范围扩大') expanded = true
    if (mutation === '后果推断') {
      inferred = true
      assert.ok(considered.includes(parent))
      assert.ok(possible(parent).some((a) => responses.some((r) => a.organizer + r + a.activity === impact)))
    }
    if (impact !== claim) continue
    if (prior[7] === claim) relays.add(from)
    else {
      assert.equal(mutation, '后果推断')
      assert.ok(lists[focus].includes(from))
    }
    recipients.add(to)
    if (first === null) first = id
  }
  for (const [person, id] of memory.entries()) {
    if (id === null) continue
    assert.equal(messages[id][2], person)
    assert.ok(messages[id][0] < spec.config.duration)
    if (messages[id][7] === claim) kept.add(person)
  }
  const initiallyUnaware = (set: Set<number>) => [...set].filter((id) => !lists[focus].includes(id)).length
  return {
    first,
    tick: first === null ? null : messages[first][0],
    actor: first === null ? null : messages[first][1],
    expanded,
    considered: considered.length > 0,
    inferred,
    received: recipients.size,
    relayed: relays.size,
    retained: kept.size,
    unawareReceived: initiallyUnaware(recipients),
    unawareRelayed: initiallyUnaware(relays),
    unawareRetained: initiallyUnaware(kept),
    alternate: null,
    inferences: [...new Set(messages.filter((m) => m[4] === '后果推断').map((m) => m[7]))],
    instead: null,
  }
}

// Reconstruct the permutation from the documented stream. Checking counts and
// nesting alone would miss an exchange of two irrelevant activity lists.
function permutation(seed: number, activity: number, population: number) {
  const order = Array.from({ length: population }, (_, i) => i)
  let state = (seed ^ 0xb5269a16 ^ Math.imul(activity + 1, 0x9e3779b1)) >>> 0
  for (let n = population; n >= 2; n--) {
    state = (state + 0x6d2b79f5) >>> 0
    let x = Math.imul(state ^ (state >>> 15), state | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    const j = Math.floor((((x ^ (x >>> 14)) >>> 0) * n) / 4294967296)
    const last = order[n - 1]
    order[n - 1] = order[j]
    order[j] = last
  }
  return order
}

function verifyRosters(proof: SeedProof, spec: Design['spec']) {
  assert.deepEqual(Object.keys(proof.cells), expected)
  const sorted = spec.config.agenda!.map((_, i) => permutation(proof.seed, i, spec.config.population))
  for (const key of expected) {
    const [mode, level] = key.split('-')
    const { audiences } = proof.cells[key]
    assert.equal(audiences.length, spec.config.agenda!.length)
    for (const [i, ids] of audiences.entries()) {
      assert.equal(ids.length, Math.round((+level / 100) * spec.config.population))
      assert.deepEqual(
        ids,
        sorted[mode === 'independent' ? i : 0].slice(0, ids.length).sort((a, b) => a - b),
      )
    }
    if (mode === 'independent') assert.deepEqual(audiences[0], proof.cells['bundle-' + level].audiences[0])
  }
}

type Recount = { seed: number; baseline: Counts; relaxed: Counts }
function verifyTotals(rows: Recount[], cell: CellSummary) {
  const n = rows.length
  assert.equal(cell.n, n)
  for (const arm of arms) {
    const report = cell[arm]
    const hits = rows.filter((r) => r[arm].first !== null)
    assert.equal(report.hits, hits.length)
    assert.deepEqual(
      report.seeds,
      hits.map((r) => r.seed),
    )
    assert.equal(report.gone, hits.filter((r) => r[arm].alternate === null).length)
    const instead = hits.map((row) => row[arm].instead)
    assert.deepEqual(
      report.instead,
      [...new Set(instead)].map((impact) => ({ impact, worlds: instead.filter((s) => s === impact).length })),
    )
    for (const entry of cell.outcomes) {
      const matched = rows.filter((r) => r[arm].inferences.includes(entry.impact))
      assert.deepEqual(entry[arm], { worlds: matched.length, firstSeed: matched[0]?.seed ?? null })
    }
    for (const key of checks) assert.equal(report[key], rows.filter((r) => r[arm][key]).length)
    for (const key of stages)
      assert.equal(
        report.people[key],
        rows.reduce((sum, r) => sum + r[arm][key], 0),
      )
    const p = hits.length / n,
      z = 1.959963984540054
    for (const i of [0, 1]) {
      const radius = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)
      close(report.interval[i], (p + (z * z) / (2 * n) + (i ? radius : -radius)) / (1 + (z * z) / n))
    }
  }
  const outcomes = [0, 0, 0, 0]
  assert.deepEqual(
    cell.outcomes.map((item) => item.impact).sort(),
    [...new Set(rows.flatMap((row) => [...row.baseline.inferences, ...row.relaxed.inferences]))].sort(),
  )
  for (const r of rows) outcomes[Number(r.baseline.received > 0) + 2 * Number(r.relaxed.received > 0)]++
  const [neither, onlyA, onlyB, both] = outcomes
  assert.deepEqual(cell.paired, { neither, onlyA, onlyB, both, delta: (onlyB - onlyA) / n })
}

function verifyPrimary(report: KnowledgeSummary) {
  if (!report.series.holdout) return assert.equal(report.primary, null)
  assert.deepEqual(Object.keys(report.series), ['repeat', 'holdout'])
  assert.deepEqual(
    [
      report.series.repeat.start,
      report.series.repeat.count,
      report.series.holdout.start,
      report.series.holdout.count,
    ],
    [0, 100, 100, 1000],
  )
  const primary = report.primary!
  assert.equal(primary.mode, 'independent')
  assert.equal(primary.percent, 50)
  assert.equal(primary.alpha, 0.05)
  assert.equal(primary.group, 'holdout')
  assert.deepEqual([report.focus, report.response, report.claim], [0, 0, '学校取消夜跑'])
  const { onlyA, onlyB } = report.series.holdout.cells['independent-50'].paired
  const n = onlyA + onlyB
  if (!n) return assert.equal(primary.p, null)
  // Independently sum the binomial tail with integer arithmetic for n <= 1000.
  let total = 1n,
    term = 1n
  for (let i = 1; i <= Math.min(onlyA, onlyB); i++) {
    term = (term * BigInt(n - i + 1)) / BigInt(i)
    total += term
  }
  assert.ok(primary.p !== null)
  close(primary.p, Math.min(1, Number(total * 2n) / 2 ** n))
}

async function readJSON<T>(file: string | URL): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function verifyExample(
  folder: string,
  design: Design,
  proof: SeedProof,
  key: string,
  row: Recount,
  primary = false,
) {
  const { spec, focus } = design
  const { seed } = proof
  const cell = proof.cells[key]
  const [mode, level] = key.split('-')
  const knowledge = { mode: mode === 'shared' ? 'bundle' : mode, coverage: Number(level) / 100 }
  const config = { ...spec.config, seed, knowledge }
  const dir = join(folder, 'examples', primary ? 'primary' : proof.group)
  async function verifySnapshot(name: string, id: number, actor?: number) {
    const w = await readJSON<World>(join(dir, name + '.snapshot.json'))
    const lists = cell.audiences.map((ids, i) => (i === focus ? ids.filter((n) => n !== actor) : ids))
    assert.deepEqual(
      w.config,
      actor === undefined ? config : { ...config, knowledge: { mode: 'manual', audiences: lists } },
    )
    assert.equal(w.tick, spec.config.duration)
    assert.deepEqual(w.topics, [{ ...spec.event, id: 0, tick: 0, source: spec.source }])
    assert.equal(w.residents.length, config.population)
    for (const [i, resident] of w.residents.entries()) {
      assert.equal(resident.id, i)
      assert.deepEqual(
        resident.agenda ?? [],
        config.agenda!.filter((_, j) => lists[j].includes(i)),
      )
    }
    assert.deepEqual(
      w.messages.map((m) => [m.tick, m.from, m.to, m.parent, m.mutation, m.time, m.location, m.impact]),
      proof.traces[id].messages,
    )
    assert.deepEqual(
      w.residents.map((r) => r.beliefs[0]?.message ?? null),
      proof.traces[id].memory,
    )
    assert.deepEqual(
      w.log
        .filter((e) => e.evidence?.evolution?.pool.some((o) => o.id === 'consequence'))
        .map((e) => e.selected),
      proof.traces[id].considered,
    )
  }
  if (primary) {
    assert.deepEqual(await readJSON(join(dir, 'scenario.json')), {
      ...spec,
      config,
      impactTarget: design.claim,
    })
  }
  const first = row.baseline.first !== null ? 'baseline' : 'relaxed'
  for (const arm of arms) {
    await verifySnapshot(arm, cell[arm].trace)
    if (row[arm].actor !== null && (primary || arm === first))
      await verifySnapshot(primary ? arm + '.without' : 'without', cell[arm].without!, row[arm].actor!)
  }
}

async function* readProof(path: string) {
  const input = createReadStream(path)
  const source = createGunzip()
  input.on('error', (error) => source.destroy(error))
  const stream = createInterface({ input: input.pipe(source), crlfDelay: Infinity })
  try {
    yield* stream
  } finally {
    stream.close()
    source.destroy()
    input.destroy()
  }
}

export async function auditKnowledge(dir: string) {
  const report = await readJSON<KnowledgeSummary>(join(dir, 'summary.json'))
  assert.equal(report.format, 'jushuo-knowledge/1')
  const spec = await readJSON<Design['spec']>(join(dir, 'scenario.json'))
  const { claim, focus, response } = report
  const design = { claim, focus, response, spec }
  const item = spec.config.agenda![focus]
  const action = (spec.rules?.evolution.responses ?? ['取消', '推迟', '调整'])[response]
  assert.equal(claim, item.organizer + action + item.activity)
  assert.ok(
    ![
      spec.event.text,
      spec.event.event,
      spec.event.impact,
      spec.event.time,
      spec.event.location,
      ...spec.event.modifiers,
      ...spec.config.agenda!.flatMap((a) => Object.values(a)),
    ].some((s) => s.includes(claim)),
  )
  assert.equal(spec.rules?.evolution.substitutions.length ?? 0, 0)
  const refs = await readJSON<Record<string, { seeds: Record<'baseline' | 'relaxed', string>[] }>>(
    new URL('../benchmarks/v2/endpoints.json', import.meta.url),
  )
  const csv = (await readFile(join(dir, 'pairs.csv'), 'utf8')).trimEnd().split('\n')
  const keys = Object.keys(report.series)
  const fields = [
    'first',
    'tick',
    'actor',
    'expanded',
    'considered',
    'inferred',
    ...stages,
    'alternate',
  ] as const
  assert.equal(
    csv[0],
    ['group', 'seed', 'mode', 'percent', ...arms.flatMap((a) => fields.map((k) => a + '_' + k))].join(','),
  )
  let pairs = 0,
    interventions = 0,
    deliveries = 0,
    endpoints = 0,
    seeds = 0
  const expectedGroups = keys.flatMap((k) =>
    Array.from({ length: report.series[k].count }, (_, i) => ({
      group: k,
      seed: report.series[k].start + i,
    })),
  )
  let recounted: Record<string, Recount[]> = {}
  let exampleSeen = false,
    primarySeen = false
  for await (const line of readProof(join(dir, 'proof.ndjson.gz'))) {
    const proof: SeedProof = JSON.parse(line)
    const { group, seed } = proof
    assert.deepEqual({ group, seed }, expectedGroups[seeds++])
    const series = report.series[group]
    if (seed === series.start) {
      recounted = Object.fromEntries(expected.map((k) => [k, []]))
      exampleSeen = false
    }
    verifyRosters(proof, spec)
    assert.match(proof.population, /^[a-f0-9]{64}$/)
    for (const key of expected) {
      const cell = proof.cells[key]
      const [mode, level] = key.split('-')
      const values: (string | number)[] = [group, seed, mode, level]
      const row = { seed } as Recount
      for (const arm of arms) {
        const { trace, without, digest } = cell[arm]
        const data = proof.traces[trace]
        const counts = verifyTrace(data, cell.audiences, design)
        deliveries += data.messages.length - 1
        if (group === 'repeat' && mode === 'shared') {
          assert.equal(digest, refs[+level ? 'agenda' : 'primary'].seeds[seed][arm])
          endpoints++
        }
        if (counts.first !== null) {
          assert.ok(without !== null)
          const lists = cell.audiences.map((ids, i) =>
            i === focus ? ids.filter((id) => id !== counts.actor) : ids,
          )
          const other = proof.traces[without]
          counts.alternate = verifyTrace(other, lists, design).actor
          counts.instead =
            other.messages.find((m) => m[0] === counts.tick && m[1] === counts.actor)?.[7] ?? null
          assert.notEqual(counts.alternate, counts.actor)
          assert.deepEqual(other.messages.slice(0, counts.first), data.messages.slice(0, counts.first))
          interventions++
        } else assert.equal(without, null)
        row[arm] = counts
        values.push(...fields.map((f) => (counts[f] === null ? '' : Number(counts[f]))))
      }
      const first = arms.find((arm) => row[arm].first !== null)
      if (first && !exampleSeen) {
        assert.deepEqual(report.examples[group], {
          seed,
          arm: first,
          cell: { mode: mode === 'shared' ? 'bundle' : mode, percent: Number(level) },
        })
        await verifyExample(dir, design, proof, key, row)
        exampleSeen = true
      }
      if (first && !primarySeen && group === 'holdout' && key === 'independent-50') {
        await verifyExample(dir, design, proof, key, row, true)
        primarySeen = true
      }
      recounted[key].push(row)
      assert.equal(csv[++pairs], values.join(','))
    }
    if (seed === series.start + series.count - 1) {
      assert.deepEqual(Object.keys(series.cells), expected)
      for (const key of expected) verifyTotals(recounted[key], series.cells[key])
      assert.equal(
        !!report.examples[group],
        expected.some((k) => series.cells[k].baseline.hits || series.cells[k].relaxed.hits),
      )
    }
  }
  assert.equal(seeds, expectedGroups.length)
  assert.equal(csv.length, pairs + 1)
  verifyPrimary(report)
  return { seeds, pairs, worlds: pairs * 2, deliveries, interventions, endpoints }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { out: { type: 'string', default: 'results/knowledge' } } })
  console.log(await auditKnowledge(resolve(values.out)))
}
