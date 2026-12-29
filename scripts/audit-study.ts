// Independent observer for the fixed five-condition study. No simulator or
// metric module is imported at runtime. Read archived message trees directly.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import type { World } from '../src/core/types.ts'
import type { Sweep } from './runner.ts'

const arms = ['baseline', 'relaxed'] as const
const ids = ['primary', 'agenda', 'shifted', 'disabled', 'transfer']
const counters = () => ({
  deliveries: 0,
  wording: 0,
  exact: 0,
  exactSeeds: [] as number[],
  relayed: 0,
  retained: 0,
})

function inspect(
  w: World,
  reported: Sweep['runs'][number]['baseline'],
  phrase: string,
  counts: ReturnType<typeof counters>,
) {
  assert.equal(w.topics.length, 1)
  assert.equal(w.tick, 12)
  assert.equal(w.residents.length, 30)
  assert.equal(w.rules.evolution.substitutions.length, 0)
  assert.ok(w.commands.every((c) => c.kind === 'rules' || c.kind === 'inject'))
  const [root, ...copies] = w.messages
  assert.equal(root.parent, null)
  assert.ok(!root.text.includes(phrase))
  const reached = new Set([root.to])
  const exact = new Set<number>()
  const audience = new Set<number>()
  let relay = false,
    wording = false,
    lossUnits = 0
  for (const [i, m] of copies.entries()) {
    assert.equal(m.id, i + 1)
    assert.ok(m.parent !== null && m.parent >= 0 && m.parent < m.id)
    const prev = w.messages[m.parent]
    assert.equal(prev.to, m.from)
    assert.equal(prev.hop + 1, m.hop)
    assert.ok(prev.tick < m.tick)
    reached.add(m.to)
    if (m.impact === phrase || m.event === phrase) {
      exact.add(m.id)
      audience.add(m.to)
      if (exact.has(m.parent)) relay = true
    }
    if (m.text.includes(phrase)) wording = true
    const changed =
      Number(m.event !== root.event) +
      Number(m.time !== root.time) +
      Number(m.location !== root.location) +
      Number(m.impact !== root.impact)
    const inflation = Math.max(0, Math.min(m.modifiers.length - root.modifiers.length, 4))
    // One basis point is 0.0001. A changed slot contributes 1750 bp.
    lossUnits += 1750 * changed + 500 * inflation + 100 * Math.min(10, m.hop)
  }
  const retained = w.residents.filter((r) => r.beliefs[0] && exact.has(r.beliefs[0].message)).length
  assert.equal(reported.distortion, Math.round(lossUnits / (copies.length || 1)) / 10000)
  assert.equal(reported.reach, reached.size / w.residents.length)
  assert.equal(reported.deliveries, copies.length)
  assert.equal(reported.exact, exact.size > 0)
  if (exact.size) {
    counts.exact++
    counts.exactSeeds.push(w.config.seed)
    assert.equal(reported.first?.message, exact.values().next().value)
    assert.equal(reported.first?.audience, audience.size)
    assert.equal(reported.first?.retained, retained)
    assert.equal(reported.relayed, relay)
  }
  counts.deliveries += copies.length
  counts.wording += Number(wording)
  counts.relayed += Number(relay)
  counts.retained += Number(retained > 0)
}

export async function auditStudy(dir: string) {
  const conditions = []
  let worlds = 0,
    deliveries = 0
  const ref = JSON.parse(await readFile(join(dir, 'summary.json'), 'utf8'))
  const seeds = Array.from({ length: 100 }, (_, i) => i)
  assert.deepEqual(ref.seeds, seeds)
  for (const [i, id] of ids.entries()) {
    const folder = join(dir, id)
    const report: Sweep = JSON.parse(await readFile(join(folder, 'sensitivity.json'), 'utf8'))
    const phrase = id === 'transfer' ? '文化馆取消合唱排练' : '学校取消夜跑'
    assert.equal(report.observation.phrase, phrase)
    const records = gunzipSync(await readFile(join(folder, 'worlds.ndjson.gz')))
      .toString('utf8')
      .trimEnd()
      .split('\n')
    assert.equal(records.length, seeds.length)
    assert.deepEqual(
      report.runs.map((r) => r.seed),
      seeds,
    )
    const totals = { baseline: counters(), relaxed: counters() }
    for (const seed of seeds) {
      const record: { seed: number; baseline: World; relaxed: World } = JSON.parse(records[seed])
      assert.equal(record.seed, seed)
      assert.deepEqual(record.baseline.config, record.relaxed.config)
      assert.deepEqual(record.baseline.topics, record.relaxed.topics)
      assert.deepEqual({ ...record.baseline.rules, mutation: 0.8 }, record.relaxed.rules)
      for (const side of arms) {
        const w = record[side]
        assert.equal(w.config.seed, seed)
        assert.equal(w.rules.mutation, side === 'baseline' ? 0.2 : 0.8)
        inspect(w, report.runs[seed][side], phrase, totals[side])
        worlds++
      }
    }
    for (const side of arms) {
      const arm = totals[side]
      deliveries += arm.deliveries
      assert.equal(report[side].exact, arm.exact)
      assert.equal(ref.conditions[i].id, id)
      assert.equal(ref.conditions[i][side].exact, arm.exact)
      assert.equal(report[side].hits, report.runs.filter((r) => r[side].hit).length)
    }
    conditions.push({ id, phrase, ...totals })
  }
  return { worlds, deliveries, conditions }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { dir: { type: 'string', default: 'results/study' } } })
  console.log(JSON.stringify(await auditStudy(resolve(values.dir)), null, 2))
}
