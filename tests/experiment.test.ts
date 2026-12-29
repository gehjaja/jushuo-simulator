import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advance, createWorld, inject } from '../src/core/engine.ts'
import { measure, series, trace, differences } from '../src/core/metrics.ts'
import { fork, replay, restore } from '../src/core/snapshot.ts'
import { campusText } from '../src/core/world.ts'
import { campusExperiment, pairedExperiment } from '../src/core/experiment.ts'

test('reach includes the source once, loss averages non-root deliveries, version counts include the root', () => {
  const empty = createWorld({ population: 8, density: 1 })
  assert.equal(measure(empty).reach, 0)
  assert.equal(measure(empty).distortion, 0)
  const start = inject(empty, campusText)
  const initial = measure(start)
  assert.equal(initial.reach, 1 / 8)
  assert.equal(initial.variants.length, 1)
  assert.equal(initial.trustChange, 0)
  const next = advance(start)
  const metrics = measure(next)
  assert.equal(metrics.reached, next.messages.length)
  assert.equal(metrics.variants.length, 1)
  assert.equal(metrics.variants[0].count, next.messages.length)
  assert.equal(metrics.distortion, 0.01)
  assert.equal(metrics.slotDeviation, 0)
  assert.equal(metrics.changedShare, 0)
})

test('trend lines reflect only the selected event, with no future ticks or future trust changes', () => {
  const a = advance(inject(createWorld(), campusText), 3)
  const both = advance(inject(a, '食堂有新菜', 4), 4)
  assert.equal(measure(both, 1).variants[0].text, '食堂有新菜')
  const trend = series(both, 0)
  assert.equal(trend.length, 8)
  for (const point of trend) {
    const past = measure(replay(both, point.tick), 0)
    assert.equal(point.reach, past.reach)
    assert.equal(point.distortion, past.distortion)
    assert.equal(point.trust, past.trust)
    assert.equal(point.variants, past.variants.length)
  }
  assert.equal(series(both, 1)[0].tick, 3)
  const trust = both.residents.flatMap((p) => p.relations).map((r) => r.trust - r.initialTrust)
  const delta = trust.reduce((a, b) => a + b, 0) / trust.length
  assert.ok(Math.abs(measure(both, 0).trustChange - delta) < 0.00001)
})

test('campus acceptance: a single mutation rule changes the variants without a forced conclusion', () => {
  const { baseline, relaxed } = campusExperiment()
  assert.equal(baseline.config.population, 30)
  assert.equal(baseline.config.seed, relaxed.config.seed)
  assert.equal(baseline.topics[0].text, '今晚八点天文社试拍星空，只关闭操场看台灯十分钟')
  assert.deepEqual(replay(baseline, 0).residents, replay(relaxed, 0).residents)
  assert.deepEqual(differences(baseline, relaxed).rules, ['mutation'])
  assert.equal(differences(baseline, relaxed).sameOrigin, true)
  const a = measure(baseline),
    b = measure(relaxed)
  assert.equal(a.cancellation, null)
  assert.equal(b.cancellation, null)
  assert.ok(
    b.distortion > a.distortion && b.changedShare > a.changedShare && b.slotDeviation > a.slotDeviation,
  )
  assert.ok(b.variants.length > a.variants.length)
  const enlarged = relaxed.messages.find((m) => m.mutation === '范围扩大')
  assert.ok(enlarged)
  const path = trace(relaxed, enlarged.id)
  assert.equal(path[0].text, campusText)
  assert.ok(path.some((m) => m.mutation === '范围扩大'))
  assert.equal(path.at(-1)?.impact, '所在场地全面停用')
  assert.equal(path.length, path.at(-1)!.hop + 1)
  assert.ok(b.milestones.some((p) => p.actor === path.at(-1)?.from && p.tick === path.at(-1)?.tick))
  assert.deepEqual(
    advance(fork(baseline, 0, '验证', { mutation: relaxed.rules.mutation }), 12).log,
    relaxed.log,
  )
  assert.equal(differences(baseline, inject(createWorld(), '不同事件')).sameOrigin, false)
})

test('the CLI writes re-importable snapshots and a machine-readable report for both arms', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-'))
  const output = execFileSync(process.execPath, ['scripts/campus.ts', '--out', dir], { encoding: 'utf8' })
  assert.match(output, /学校取消夜跑/)
  const report = JSON.parse(await readFile(join(dir, 'comparison.json'), 'utf8'))
  assert.equal(report.firstDivergence.name, '许言')
  assert.equal(report.firstDivergence.right.transmission.mutation, '时间偏移')
  assert.equal(report.relaxed.match, null)
  assert.deepEqual(report.relaxed.trace, [])
  for (const key of ['baseline', 'relaxed']) {
    const world = restore(await readFile(join(dir, key + '.snapshot.json'), 'utf8'))
    assert.deepEqual(report[key].metrics, measure(world))
    assert.equal(report[key].tick, 12)
  }
})

test('tracking a claim separates deliveries from current memories, scoped to one topic and independent of the root text', async () => {
  const { trackClaim } = await import('../src/core/metrics.ts')
  const { baseline, relaxed } = pairedExperiment(
    JSON.parse(await readFile('experiments/campus-agenda.json', 'utf8')),
    80,
  )
  assert.equal(trackClaim(baseline), null)
  const claim = trackClaim(relaxed)
  assert.deepEqual(claim, measure(relaxed).cancellation)
  assert.equal(claim?.audience, 11)
  assert.equal(claim?.retained, 7)
  assert.ok(claim?.relayed)
  const chain = trace(relaxed, claim!.message)
  assert.deepEqual(
    chain.map((m) => m.mutation),
    [null, null, '范围扩大', '后果推断'],
  )
  assert.equal(chain.at(-1)?.impact, '学校取消夜跑')
  assert.equal(trackClaim(replay(relaxed, 3))?.retained, 0)
  const start = inject(createWorld(), {
    event: '图书馆整理书架',
    time: '明早',
    location: '一层',
    impact: '借阅暂停',
    text: '图书馆内部整理',
  })
  const injected = inject(start, '今晚操场拍摄，借阅暂停', 1)
  assert.equal(trackClaim(injected, 0, '内部整理'), null)
  assert.equal(trackClaim(injected, 0, '借阅暂停')?.audience, 1)
  assert.equal(trackClaim(injected, 1, '图书馆'), null)
  assert.equal(trackClaim(advance(injected), 0, '借阅暂停')?.retained, 1)
})

test('paired reports trace arbitrary slot phrases and distinguish model decisions from rule changes', async () => {
  const { buildComparison } = await import('../src/core/report.ts')
  const { baseline, relaxed } = campusExperiment()
  const result = buildComparison(baseline, relaxed, { phrase: '全面停用' })
  assert.deepEqual(result.rulesChanged, ['mutation'])
  assert.equal(result.observation.mode, 'literal')
  assert.equal(result.firstDivergence?.name, '许言')
  assert.equal(result.branches[0].match?.audience, 4)
  assert.equal(result.branches[1].match?.retained, 7)
  assert.equal(result.branches[1].trace.at(-1)?.from, '沈星河')
  const { stepWithModel } = await import('../src/core/step.ts')
  const start = advance(inject(createWorld({ population: 10, density: 1, seed: 17 }), campusText))
  const withModel = await stepWithModel(start, async () => null)
  const compared = buildComparison(advance(start), withModel)
  assert.ok(compared.modelHistoryDiffers)
  assert.ok(compared.branches[1].modelInteractions > 0)
  assert.equal(compared.firstDivergence, null)
})

test('the first divergence identifies a real decision versus an input or metric difference', async () => {
  const { baseline, relaxed } = campusExperiment()
  const metrics = await import('../src/core/metrics.ts')
  const first = metrics.firstDivergence(baseline, relaxed)
  assert.equal(first?.tick, 2)
  assert.equal(first?.actor, 7)
  assert.equal(first?.left?.action, 'forward')
  assert.equal(first?.right?.action, 'edit')
  assert.equal(metrics.firstDivergence(baseline, baseline), null)
  assert.equal(metrics.firstDivergence(baseline, relaxed, 0, 1), null)
})

test('transient rule changes are visible even when final settings match', async () => {
  const { changeRules } = await import('../src/core/engine.ts')
  const same = inject(createWorld(), campusText)
  const changed = changeRules(advance(changeRules(same, { mutation: 1 }), 4), same.rules)
  const diff = differences(advance(same, 12), advance(changed, 12))
  assert.equal(diff.rules.length, 0)
  assert.deepEqual(diff.earlierRules, ['mutation'])
  const noChange = changeRules(changeRules(same, { mutation: 1 }), same.rules)
  assert.deepEqual(differences(advance(same, 12), advance(noChange, 12)).earlierRules, [])
})

test('a rule decision can be audited against the local contact and same seeded draws across arms', () => {
  const { baseline, relaxed } = campusExperiment()
  const originalContact = replay(baseline, 1).residents[7].relations.find((e) => e.to === 0)
  const a = baseline.log.find((e) => e.actor === 7 && e.tick === 2)!.evidence
  const b = relaxed.log.find((e) => e.actor === 7 && e.tick === 2)!.evidence
  assert.ok(a && b)
  assert.equal(a.trust, originalContact?.trust ?? null)
  assert.deepEqual(
    a.trials.map((t) => t.draw),
    b.trials.map((t) => t.draw),
  )
  const lower = a.trials.find((t) => t.kind === 'mutation')!,
    higher = b.trials.find((t) => t.kind === 'mutation')!
  assert.ok(lower.draw >= lower.probability)
  assert.ok(higher.draw < higher.probability)
  assert.deepEqual(baseline.log[1].evidence?.trials, [])
})

test('the observer distinguishes a positive night-run claim from an explicit denial or question', () => {
  const claim = (text: string) => measure(inject(createWorld(), text)).cancellation
  assert.equal(claim('学校并未取消夜跑'), null)
  assert.equal(claim('学校取消夜跑了吗？'), null)
  assert.equal(claim('天文社试拍，不影响夜跑'), null)
  assert.ok(claim('今晚夜跑活动被取消'))
  assert.ok(claim('校方宣布，今晚的夜跑取消'))
})

test('the optional paired sweep reports actual per-seed results alongside the fixed example', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-sweep-'))
  execFileSync(process.execPath, ['scripts/campus.ts', '--out', dir, '--seeds', '3'], { stdio: 'pipe' })
  const results = JSON.parse(await readFile(join(dir, 'sensitivity.json'), 'utf8'))
  assert.equal(results.runs.length, 3)
  for (const seed of [0, 1, 2]) {
    const row = results.runs[seed]
    const m = measure(advance(inject(createWorld({ seed }), campusText), 12))
    assert.equal(row.seed, seed)
    assert.equal(row.baseline.distortion, m.distortion)
    assert.equal(row.baseline.cancellation, !!m.cancellation)
  }
  assert.ok(results.relaxed.meanDistortion >= 0 && results.relaxed.meanDistortion <= 1)
  const original = JSON.parse(await readFile(join(dir, 'comparison.json'), 'utf8'))
  assert.equal(original.config.seed, 20250204)
})
