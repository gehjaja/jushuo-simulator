import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inject, createWorld } from '../src/core/engine.ts'
import { campusText } from '../src/core/world.ts'
import { reference, verifyInitial, studyScenarios } from '../scripts/study-design.ts'
import { pairedExperiment } from '../src/core/experiment.ts'
import { rowFor } from '../src/core/batch.ts'

test('historical fixtures pin the seed order, population, topology and unmodified intervention', async () => {
  const old = await reference()
  assert.deepEqual(
    old.seeds,
    Array.from({ length: 100 }, (_, i) => i),
  )
  assert.equal(old.baseline.hits, 39)
  assert.equal(old.relaxed.hits, 96)
  for (const seed of old.seeds) verifyInitial(inject(createWorld({ seed }), campusText), old)
  assert.throws(() => verifyInitial(inject(createWorld({ seed: 2, density: 0.15 }), campusText), old))
  const raw = JSON.parse(readFileSync('benchmarks/v1/sensitivity.json', 'utf8'))
  assert.deepEqual(
    raw.runs.map((r: { seed: number }) => r.seed),
    old.seeds,
  )
})

test('ablation conditions change only declared information or rules, with no hidden lexicon or substituted target', async () => {
  const scenarios = await studyScenarios()
  const runs = scenarios.map((s) => pairedExperiment(s.spec, 2))
  assert.equal(runs.length, 5)
  const [raw, context, shifted, disabled, transfer] = runs.map((r) => r.baseline)
  assert.equal(raw.config.agenda, undefined)
  assert.equal(context.config.agenda?.length, 4)
  assert.deepEqual(context.rules, raw.rules)
  assert.deepEqual(context.rules, shifted.rules)
  assert.deepEqual(context.rules, transfer.rules)
  assert.deepEqual(context.config, disabled.config)
  assert.equal(disabled.rules.evolution.weights.consequence, 0)
  assert.deepEqual(raw.topics, context.topics)
  assert.deepEqual(rowFor(runs[0]).baseline, rowFor(runs[2]).baseline)
  assert.deepEqual(rowFor(runs[0]).relaxed, rowFor(runs[3]).relaxed)
  for (const [i, s] of scenarios.entries()) {
    assert.ok(!JSON.stringify(s.spec).includes(i === 4 ? '文化馆取消合唱排练' : '学校取消夜跑'))
    assert.equal(runs[i].relaxed.rules.evolution.substitutions.length, 0)
  }
})

test('the design check detects changes to shared behavioral constants even if both arms use them', async () => {
  const { validateDesign } = await import('../scripts/study-design.ts')
  const { changeRules } = await import('../src/core/engine.ts')
  const primary = studyScenarios()[0]
  const w = inject(createWorld({ seed: 42 }), campusText)
  validateDesign(primary, w)
  for (const patch of [{ authority: 0.55 }, { sharing: 0.9 }, { maxHops: 12 }]) {
    assert.throws(() => validateDesign(primary, changeRules(w, patch)))
  }
})
