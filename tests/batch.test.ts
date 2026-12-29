import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { pairedExperiment, campusExperiment } from '../src/core/experiment.ts'
import { track, observationFor } from '../src/core/observation.ts'
import { summarize, rowFor, reseed } from '../src/core/batch.ts'
import { advance, inject, createWorld } from '../src/core/engine.ts'
import { stepWithModel } from '../src/core/step.ts'
import { measure, differences } from '../src/core/metrics.ts'
import { restore, replay } from '../src/core/snapshot.ts'
import { buildComparison } from '../src/core/report.ts'

test('the same pair can be regenerated at any seed and scored without feeding targets to the simulation', () => {
  const demo = campusExperiment()
  const rows = [0, 1, 2, 3].map((seed) => {
    const original = campusExperiment(seed)
    const run = reseed(demo, seed)
    assert.deepEqual(original, run)
    assert.deepEqual(differences(run.baseline, run.relaxed).rules, ['mutation'])
    assert.deepEqual(replay(run.baseline, 0).residents, replay(run.relaxed, 0).residents)
    const row = rowFor(run)
    const alternate = rowFor(run, { phrase: '所在场地全面停用' })
    assert.deepEqual(row.baseline.distortion, alternate.baseline.distortion)
    assert.equal(row.relaxed.reach, measure(run.relaxed).reach)
    assert.equal(row.seed, seed)
    assert.equal(row.baseline.hit, false)
    assert.equal(row.relaxed.hit, false)
    assert.doesNotMatch(JSON.stringify(run), /取消夜跑/)
    return row
  })
  const summary = summarize(rows)
  assert.equal(summary.seedCount, 4)
  assert.equal(summary.paired.neither, 4)
  assert.throws(() => summarize([]))
  assert.throws(() => summarize([rows[0], rows[0]]))
  assert.throws(() => rowFor({ baseline: demo.baseline, relaxed: campusExperiment(3).relaxed }))
})

test('the default observer is generic outside the original experiment and never counts supplied claims as new', () => {
  const pair = pairedExperiment({ event: '明早农场举办展会，部分展厅开放' })
  const natural = observationFor(pair.baseline, 0)
  assert.equal(natural.mode, 'novel')
  const queried = observationFor(pair.baseline, 0, '展厅开放')
  const match = track(pair.relaxed, 0, queried)
  assert.ok(match)
  assert.equal(match.origin, 'input')
  assert.equal(match.message, 0)
  assert.equal(rowFor(pair, { phrase: '展厅开放' }).relaxed.hit, false)
  assert.equal(rowFor(pair, { phrase: '展厅开放' }).relaxed.initial, true)
  const empty = advance(createWorld(), 12)
  assert.equal(track(empty, 0, natural), null)
  const other = pairedExperiment({ event: '明晚操场音乐会，门票免费' })
  assert.equal(buildComparison(other.baseline, other.relaxed).observation.mode, 'novel')
})

test('explicit substitutions are labeled as such, distinct from outcomes with background knowledge', () => {
  const none = { scope: 0, consequence: 0, omit: 0, place: 0, qualify: 0, time: 0, assert: 0 }
  const pair = pairedExperiment(
    {
      config: { density: 1, population: 12 },
      event: '明天社区聚餐，需登记',
      rules: {
        evolution: {
          weights: none,
          substitutions: [{ name: '添加费用', slot: 'impact', find: '需登记', replace: '需缴费', weight: 5 }],
        },
      },
      mutationB: 1,
    },
    17,
  )
  const row = rowFor(pair, { phrase: '需缴费' })
  assert.equal(row.relaxed.hit, true)
  assert.equal(row.relaxed.first?.origin, 'custom')
  assert.equal(row.relaxed.first?.trace[0].mutation, null)
  assert.ok(row.relaxed.first?.trace.some((h) => h.mutation === '自定义改写'))
  assert.throws(() => pairedExperiment({ event: '活动', rules: { evolution: { weights: { time: -1 } } } }))
})

test('sweeps refuse to assign one model reply to a different seed or to mix mismatched time lines', async () => {
  const active = advance(
    inject(createWorld({ population: 10, density: 1, seed: 17 }), '今晚活动，欢迎大家参加'),
  )
  const model = await stepWithModel(active, async () => null)
  assert.ok(model.commands.some((c) => c.kind === 'model'))
  assert.throws(() => reseed({ baseline: model, relaxed: model }, 3), /模型/)
  assert.throws(() => reseed({ baseline: active, relaxed: advance(active) }, 3))
})

test('CLI accepts any event, reusable scenario, observation and one-seed override; fail on typos', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-events-'))
  const invoke = (...args: string[]) =>
    execFileSync(process.execPath, ['scripts/campus.ts', '--out', dir, ...args], {
      stdio: 'pipe',
      encoding: 'utf8',
    })
  invoke(
    '--event',
    '明天港口开放，只有部分船只可入内',
    '--target',
    '全部船只',
    '--seed',
    '42',
    '--seeds',
    '3',
  )
  const w = restore(await readFile(join(dir, 'baseline.snapshot.json'), 'utf8'))
  assert.equal(w.config.seed, 42)
  assert.equal(w.topics[0].text, '明天港口开放，只有部分船只可入内')
  const report = JSON.parse(await readFile(join(dir, 'comparison.json'), 'utf8'))
  assert.equal(report.observation.phrase, '全部船只')
  const sweep = JSON.parse(await readFile(join(dir, 'sensitivity.json'), 'utf8'))
  assert.deepEqual(
    sweep.runs.map((r: { seed: number }) => r.seed),
    [0, 1, 2],
  )
  assert.throws(() => invoke('--event', 'x', '--scenario', 'experiments/culture.json'))
  invoke('--scenario', 'experiments/culture.json', '--seeds', '2')
  const custom = restore(await readFile(join(dir, 'relaxed.snapshot.json'), 'utf8'))
  assert.equal(custom.config.agenda?.[0].activity, '合唱排练')
  assert.doesNotMatch(JSON.stringify(custom), /夜跑/)
})

test('stage counts distinguish having an opportunity, actually inferring, and uttering the tracked phrase', async () => {
  const { spec } = (await import('../src/conditions.ts')).conditions().find((c) => c.id === 'agenda')!
  const selected = pairedExperiment(spec, 80)
  const counts = rowFor(selected).relaxed
  assert.ok(counts.expanded && counts.considered && counts.inferred && counts.hit)
  const alternate = rowFor(selected, { phrase: '与实验无关的短句' }).relaxed
  assert.ok(alternate.expanded && alternate.considered && alternate.inferred && !alternate.hit)
  const unprimed = rowFor(campusExperiment(80))
  assert.equal(unprimed.relaxed.considered, false)
  assert.equal(unprimed.relaxed.inferred, false)
  const rows = [44, 80, 94].map((seed) => rowFor(pairedExperiment(spec, seed)))
  const sums = summarize(rows)
  assert.equal(sums.baseline.expanded, rows.filter((r) => r.baseline.expanded).length)
  assert.equal(sums.relaxed.considered, rows.filter((r) => r.relaxed.considered).length)
  assert.equal(sums.relaxed.inferred, rows.filter((r) => r.relaxed.inferred).length)
  assert.equal(sums.paired.distortionHigher + sums.paired.distortionLower + sums.paired.distortionEqual, 3)
})
