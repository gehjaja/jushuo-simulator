import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { conditions, parseScenario, scenarioFile, portableScenario } from '../src/conditions.ts'
import { pairedExperiment, campusExperiment } from '../src/core/experiment.ts'
import { advance, changeRules } from '../src/core/engine.ts'
import { replay } from '../src/core/snapshot.ts'

test('a scene file works with any subject and keeps scoring out of both arms', () => {
  const text = readFileSync('experiments/custom.json', 'utf8')
  const scene = parseScenario(text)
  assert.equal(scene.phrase, '要买票')
  assert.equal(Object.hasOwn(scene.spec, 'target'), false)
  const pair = pairedExperiment(scene.spec, 22)
  assert.equal(pair.baseline.topics[0].location, '松林街区')
  assert.equal(pair.baseline.rules.evolution.weights.scope, 2)
  for (const preset of [...conditions(), scene]) {
    const result = pairedExperiment(preset.spec, 44)
    const extracted = portableScenario(result, preset.phrase)
    assert.ok(extracted)
    const imported = parseScenario(JSON.stringify(scenarioFile(extracted)))
    assert.equal(imported.phrase, preset.phrase)
    const second = pairedExperiment(imported.spec)
    for (const k of ['baseline', 'relaxed'] as const) {
      assert.deepEqual(second[k].config, result[k].config)
      assert.deepEqual(second[k].rules, result[k].rules)
      assert.deepEqual(second[k].messages, result[k].messages)
      assert.deepEqual(second[k].log, result[k].log)
    }
  }
})

test('invalid scenes are rejected before running and complex branch histories cannot be flattened', () => {
  for (const input of [
    {},
    { event: '活动', observer: 'foo' },
    { event: '活动', target: 123 },
    { event: '活动', source: 30 },
    { event: '活动', config: { seed: -1 } },
    { event: '活动', config: { gender: 'test' } },
    { event: '活动', rules: { mutation: 9 } },
    { event: '活动', mutationB: -1 },
    { event: '活动', rules: { evolution: { weights: { propagate: 2 } } } },
    { event: { event: '活动', location: '机场', time: '下午', impact: '正常', surprise: 'x' } },
    { event: '会议', target: 'x'.repeat(161) },
  ]) {
    assert.throws(() => parseScenario(JSON.stringify(input)))
  }
  const pair = campusExperiment()
  assert.equal(
    portableScenario({
      ...pair,
      relaxed: advance(changeRules(replay(pair.baseline, 4), { mutation: 0.4 }), 8),
    }),
    null,
  )
  assert.equal(portableScenario({ ...pair, baseline: campusExperiment(50).baseline }), null)
  assert.equal(portableScenario({ ...pair, relaxed: changeRules(pair.relaxed, { authority: 1 }) }), null)
})

test('knowledge experiments keep exact impact matching when exporting a paired scene', () => {
  const pair = pairedExperiment(conditions()[1].spec, 80)
  const saved = portableScenario(pair, '学校取消夜跑', true)!
  const file = scenarioFile(saved)
  assert.equal(file.impactTarget, '学校取消夜跑')
  const loaded = parseScenario(JSON.stringify(file))
  assert.equal(loaded.exactImpact, true)
  assert.equal(loaded.phrase, '学校取消夜跑')
  assert.ok(!JSON.stringify(loaded.spec).includes('学校取消夜跑'))
  assert.throws(() => parseScenario(JSON.stringify({ ...file, target: '夜跑' })))
})
