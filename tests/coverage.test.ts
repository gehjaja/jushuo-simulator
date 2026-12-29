import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conditions, exampleAgenda } from '../src/conditions.ts'
import { prepare, runCell, observe, intervene, inspect, designCells, cellKey } from '../src/coverage.ts'
import { summarizeCell, wilson, mcnemar } from '../src/coverage-stats.ts'
import { replay, restore, serialize } from '../src/core/snapshot.ts'
import { rosters } from '../src/core/knowledge.ts'
import { differences, firstDivergence, measure, series } from '../src/core/metrics.ts'
import { rerunnable } from '../src/core/batch.ts'
import { pairedExperiment } from '../src/core/experiment.ts'
import { campusText } from '../src/core/world.ts'

const scene = conditions()[1].spec
const all = { mode: 'bundle' as const, percent: 100 }
const none = { mode: 'independent' as const, percent: 0 }

test('exact half-basis-point means round up consistently in trends and total loss', () => {
  const d = prepare(scene)
  const world = runCell(d, { mode: 'independent', percent: 50 }, 856).relaxed
  const counter = intervene(world, d)!
  // The observed sum is exactly 80,300 basis points across 40 deliveries.
  assert.equal(counter.messages.length - 1, 40)
  assert.equal(measure(counter).distortion, 0.2008)
  assert.equal(series(counter).at(-1)?.distortion, 0.2008)
})

test('only 12 distinct conditions. Endpoints reproduce both v2 scenes including the full trajectory', () => {
  const design = prepare(scene)
  assert.equal(design.claim, '学校取消夜跑')
  assert.equal(designCells.length, 12)
  assert.equal(new Set(designCells.map(cellKey)).size, 12)
  assert.equal(cellKey(none), cellKey({ ...all, percent: 0 }))
  for (const [cell, spec] of [
    [all, scene],
    [none, { event: campusText }],
  ] as const) {
    const pair = runCell(design, cell, 80)
    const old = pairedExperiment(spec, 80)
    for (const key of ['baseline', 'relaxed'] as const) {
      for (const part of ['rules', 'topics', 'messages', 'log', 'residents', 'commands'] as const)
        assert.deepEqual(pair[key][part], old[key][part])
    }
    assert.deepEqual(differences(pair.baseline, pair.relaxed).rules, ['mutation'])
  }
  assert.throws(() => runCell(design, { ...all, percent: 101 }, 80))
})

test('impact equality distinguishes delivery, re-transmission and terminal memory. Only matching parent counts', () => {
  const design = prepare(scene)
  const w = runCell(design, all, 80).relaxed
  const obs = observe(w, design)
  assert.equal(obs.first, 11)
  assert.equal(obs.received.length, 11)
  assert.deepEqual(obs.relayed, [4, 5, 6, 10, 20])
  assert.deepEqual(obs.retained, [3, 4, 5, 6, 9, 19, 20])
  assert.deepEqual(observe(replay(w, 3), design).retained, [])
  assert.equal(observe(replay(w, 3), design).received.length, 2)
  assert.equal(observe(replay(w, 3), design).relayed.length, 0)
  assert.equal(observe(w, { ...design, claim: '取消夜跑' }).first, null)
  assert.equal(observe(w, { ...design, claim: w.topics[0].impact }).first, null)
})

test('counterfactual removes exactly one prior, keeps decisions paired up to its first consequence and replays', () => {
  const design = prepare(scene)
  const w = runCell(design, all, 80).relaxed
  const before = serialize(w)
  const counter = intervene(w, design)!
  assert.deepEqual(counter.commands, w.commands)
  assert.equal(counter.config.seed, w.config.seed)
  const ids = rosters(w)
  ids[0] = ids[0].filter((id) => id !== 27)
  assert.deepEqual(rosters(counter), ids)
  assert.equal(differences(w, counter).sameOrigin, false)
  assert.equal(differences(w, counter).knowledgeOnly, true)
  assert.equal(firstDivergence(w, counter)?.actor, 27)
  assert.equal(firstDivergence(w, counter)?.tick, 3)
  assert.deepEqual(replay(w, 2).messages, replay(counter, 2).messages)
  assert.equal(observe(counter, design).first, null)
  assert.throws(() => rerunnable({ baseline: w, relaxed: counter }))
  assert.deepEqual(restore(serialize(counter)), counter)
  assert.equal(serialize(w), before)
  assert.equal(intervene(counter, design), null)
  assert.throws(() =>
    intervene(
      { ...w, commands: [...w.commands, { kind: 'model', tick: 3, actor: 27, topic: 0, output: null }] },
      design,
    ),
  )
  const manual = pairedExperiment(
    {
      ...scene,
      config: { agenda: exampleAgenda(), knowledge: { mode: 'manual', audiences: [[27], [27], [], []] } },
    },
    80,
  ).relaxed
  const { counts } = inspect(manual, design)
  assert.equal(counts.actor, 27)
  assert.equal(counts.unawareReceived, counts.received)
  assert.equal(counts.unawareRelayed, 5)
  assert.equal(counts.unawareRetained, 7)
})

test('a generic observer for any activity and response stays out of the simulation and fixes input parsing', () => {
  const spec = conditions()[4].spec
  const design = prepare(spec, 1, 1)
  const first = prepare(spec)
  assert.equal(design.claim, '文化馆推迟美术课')
  assert.deepEqual(runCell(design, all, 44), runCell(first, all, 44))
  assert.deepEqual(runCell(first, none, 44).baseline.topics, runCell(first, all, 44).baseline.topics)
  assert.doesNotMatch(JSON.stringify(design.spec), /文化馆推迟美术课|学校|夜跑|claim/)
  assert.throws(() => prepare(spec, 4, 0))
  assert.throws(() => prepare(spec, 0, 3))
  assert.throws(() => prepare({ event: '消息' }))
  assert.throws(() => prepare({ ...spec, event: '文化馆取消合唱排练' }))
  assert.throws(() =>
    prepare({
      ...spec,
      rules: {
        evolution: { substitutions: [{ name: '改', slot: 'event', find: '绘画', replace: 'A', weight: 1 }] },
      },
    }),
  )
  assert.throws(() =>
    prepare({ ...scene, config: { agenda: [...exampleAgenda(), { ...exampleAgenda()[0], time: '明天' }] } }),
  )
  const raw = prepare({ ...spec, event: '周五下午三点绘画展布展，临时封闭文化馆东厅两小时' })
  assert.deepEqual(runCell(raw, none, 44).baseline.topics, runCell(raw, all, 44).baseline.topics)
})

test('exact paired statistic uses discordant pairs only. Wilson limits stay in [0,1] at both boundaries', () => {
  assert.equal(mcnemar(0, 0), null)
  assert.ok(Math.abs(mcnemar(6, 0)! - 0.03125) < 1e-14)
  assert.ok(Math.abs(mcnemar(1, 9)! - 22 / 1024) < 1e-14)
  assert.equal(mcnemar(2, 1), 1)
  assert.equal(mcnemar(5000, 5000), 1)
  assert.ok(mcnemar(4900, 5100)! > 0 && mcnemar(4900, 5100)! < 0.05)
  assert.throws(() => mcnemar(-1, 1))
  assert.throws(() => wilson(0, 0))
  assert.equal(wilson(0, 100)[0], 0)
  assert.equal(wilson(100, 100)[1], 1)
  assert.ok(Math.abs(wilson(0, 100)[1] - 0.0369934982) < 1e-9)
  const design = prepare(scene)
  const rows = [44, 80, 94, 0].map((seed) => {
    const p = runCell(design, all, seed)
    return { seed, baseline: inspect(p.baseline, design).counts, relaxed: inspect(p.relaxed, design).counts }
  })
  const s = summarizeCell(rows)
  assert.deepEqual(s.paired, { neither: 1, both: 0, onlyA: 1, onlyB: 2, delta: 0.25 })
  assert.deepEqual(s.baseline.seeds, [44])
  assert.deepEqual(s.relaxed.seeds, [80, 94])
  assert.equal(s.relaxed.relayed, 2)
  assert.equal(s.relaxed.people.relayed, 6)
  assert.equal(s.relaxed.people.unawareReceived, 0)
  assert.equal(s.relaxed.gone, 2)
  assert.throws(() => summarizeCell([]))
  assert.throws(() => summarizeCell([...rows, rows[0]]))
})

test('a saved diagnostic pair preserves the exact impact observer outside resident views and records knowledge-only changes', async () => {
  const { addPair, demo, loadLab, saveLab } = await import('../src/lab.ts')
  const { buildComparison } = await import('../src/core/report.ts')
  const { rowFor } = await import('../src/core/batch.ts')
  const d = prepare(scene)
  const base = runCell(d, all, 80).relaxed
  const other = intervene(base, d)!
  const lab = loadLab(saveLab(addPair(demo(), { baseline: base, relaxed: other }, 0, d.claim)))
  assert.equal(lab.runs[lab.active].impactTarget, d.claim)
  const report = buildComparison(base, other, { phrase: d.claim, exactImpact: true })
  assert.equal(report.observation.mode, 'impact')
  assert.equal(report.knowledgeChanges?.length, 1)
  assert.deepEqual(report.knowledgeChanges?.[0], {
    id: 27,
    name: '程野',
    activity: '夜跑',
    index: 0,
    left: true,
    right: false,
  })
  assert.equal(report.branches[0].match?.message, 11)
  assert.equal(report.branches[1].match, null)
  const pair = runCell(d, all, 80)
  assert.equal(rowFor(pair, { phrase: '取消夜跑', exactImpact: true }).relaxed.hit, false)
  assert.equal(rowFor(pair, { phrase: '取消夜跑' }).relaxed.hit, true)
})

test('deep links only select known groups, valid seeds and existing exposure levels', async () => {
  const { knowledgeLink } = await import('../src/knowledge-link.ts')
  assert.equal(knowledgeLink('?knowledge=file&text=secret'), undefined)
  assert.deepEqual(knowledgeLink('?knowledge=holdout&coverage=50&seed=216&mode=independent&arm=B'), {
    group: 'holdout',
    mode: 'independent',
    percent: 50,
    seed: 216,
    arm: 'relaxed',
  })
  assert.deepEqual(knowledgeLink('?knowledge=repeat&coverage=60&seed=0&mode=bundle&arm=A'), {
    group: 'repeat',
    mode: 'bundle',
    percent: 60,
    seed: 0,
    arm: 'baseline',
  })
  assert.deepEqual(knowledgeLink('?knowledge=holdout&seed=0&mode=xxx&coverage=33&arm=drop'), {
    group: 'holdout',
    mode: 'independent',
    percent: 50,
    seed: undefined,
    arm: undefined,
  })
  assert.equal(knowledgeLink('?knowledge=repeat&seed=100')?.seed, undefined)
})

test('all inferred alternatives count distinct worlds. An intervention also records what the actor said instead', () => {
  const d = prepare(scene)
  const rows = [44, 80, 94].map((seed) => {
    const p = runCell(d, all, seed)
    return { seed, baseline: inspect(p.baseline, d).counts, relaxed: inspect(p.relaxed, d).counts }
  })
  const s = summarizeCell(rows)
  const hit = s.outcomes.find((r) => r.impact === d.claim)!
  assert.deepEqual(hit, {
    impact: d.claim,
    baseline: { worlds: 1, firstSeed: 44 },
    relaxed: { worlds: 2, firstSeed: 80 },
  })
  assert.equal(
    s.relaxed.instead.reduce((n, v) => n + v.worlds, 0),
    2,
  )
  assert.ok(!s.relaxed.instead.some((v) => v.impact === d.claim))
})

test('the second independent sender still produces the claim when the first loses the activity', async () => {
  const scenario = (await import('../experiments/parallel-sources.json', { with: { type: 'json' } })).default
  const design = prepare({ ...scenario, config: { ...scenario.config, template: 'community' } })
  const w = runCell(design, all, 0).baseline
  const { counts, counter } = inspect(w, design)
  assert.equal(counts.tick, 2)
  assert.equal(counts.actor, 4)
  assert.equal(counts.alternate, 7)
  assert.ok(counter)
  const second = counter.messages[observe(counter, design).first!]
  assert.equal(second.from, 7)
  assert.equal(second.tick, 2)
  assert.equal(second.impact, '船社暂停渡运')
  assert.notEqual(counter.messages[second.parent!].impact, second.impact)
  assert.deepEqual(restore(serialize(counter)), counter)
})
