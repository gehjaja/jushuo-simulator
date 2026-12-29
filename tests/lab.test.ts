import test from 'node:test'
import assert from 'node:assert/strict'
import {
  demo,
  move,
  watch,
  edit,
  branchOff,
  loadLab,
  saveLab,
  addRun,
  previewEnd,
  localTime,
} from '../src/lab.ts'
import { stepWithModel } from '../src/core/step.ts'
import { parseEvent } from '../src/core/content.ts'
import { createWorld, changeRules, inject } from '../src/core/engine.ts'
import { measure } from '../src/core/metrics.ts'

test('scrubbing to before an intervention and back restores it exactly', () => {
  let lab = demo()
  assert.equal(watch(lab).tick, 5)
  lab = edit(lab, (w) => inject(w, '食堂停电', 7))
  const original = watch(move(lab, 8))
  const rewound = move(move(lab, 8), 0)
  assert.equal(watch(rewound).topics.length, 1)
  assert.deepEqual(watch(move(rewound, 8)), original)
  assert.deepEqual(loadLab(JSON.stringify(rewound)), rewound)
  assert.throws(() => loadLab('{"active":4,"runs":[]}'))
})

test('editing the past preserves the future on its original branch, cloning at zero retains the event', () => {
  const lab = demo()
  const past = move(lab, 2)
  const changed = edit(past, (w) => changeRules(w, { mutation: 0 }))
  assert.equal(changed.runs.length, lab.runs.length + 1)
  assert.equal(watch(changed).rules.mutation, 0)
  assert.deepEqual(changed.runs[0], past.runs[0])
  assert.equal(watch(changed).branch.forkTick, 2)
  const cloned = branchOff(lab, 0, '从头运行', { sharing: 0 })
  assert.equal(watch(cloned).tick, 0)
  assert.equal(measure(previewEnd(cloned.runs[cloned.active])).reached, 1)
  assert.throws(() => branchOff(cloned, 0, '从头运行', {}))
})

test('the comparison previews the two final outcomes without changing either cursor', () => {
  const lab = demo()
  const projected = lab.runs.map(previewEnd)
  assert.equal(measure(projected[0]).cancellation, null)
  assert.equal(measure(projected[1]).cancellation, null)
  assert.ok(measure(projected[1]).distortion > measure(projected[0]).distortion)
  assert.equal(watch(lab).tick, 5)
  const next = addRun(lab, createWorld({ template: 'community' }))
  assert.equal(watch(next).config.population, 20)
  assert.notEqual(next.runs[next.active].group, lab.runs[lab.active].group)
})

test('clock handles midnight and multiple days', () => {
  const w = createWorld({ startTime: '23:30', minutesPerTick: 30, duration: 72 })
  assert.equal(localTime(w.config, 0), '23:30')
  assert.equal(localTime(w.config, 1), '次日 00:00')
  assert.equal(localTime(w.config, 50), '第 3 天 00:30')
})

test('browser autosaves use compact, validated command histories including model replies and old cursors', async () => {
  const start = inject(createWorld({ population: 10, density: 1, seed: 17 }), '今晚图书馆清洁，提前闭馆')
  const first = await stepWithModel(start, async () => null)
  const next = await stepWithModel(first, async () => ({
    content: parseEvent('今晚图书馆维护，闭馆'),
    reason: '本地判断',
    raw: '记录输出',
  }))
  const lab = move(addRun(demo(), next), 1)
  const saved = saveLab(lab)
  assert.ok(saved.includes('记录输出'))
  assert.ok(!saved.includes('"residents"'))
  assert.ok(saved.length < JSON.stringify(lab).length / 10)
  assert.deepEqual(loadLab(saved), lab)
  assert.deepEqual(watch(loadLab(saved)), first)
  assert.throws(() => loadLab(saved.replace('"tick":5', '"tick":-3')))
  assert.throws(() => loadLab(saved.replace('jushuo/2', 'unknown/9')))
})

test('a study link opens only a named public preset, and saving a pair adds an independent group', async () => {
  const { addPair } = await import('../src/lab.ts')
  const { conditions, studyLink } = await import('../src/conditions.ts')
  const { pairedExperiment } = await import('../src/core/experiment.ts')
  assert.equal(studyLink('?study=invalid&seed=27'), undefined)
  assert.equal(studyLink('?study=file'), undefined)
  assert.deepEqual(studyLink('?study=agenda&seed=80'), { id: 'agenda', seed: 80 })
  assert.deepEqual(studyLink('?study=primary&seed=0'), { id: 'primary', seed: 0 })
  assert.equal(studyLink('?study=primary&seed=100')?.seed, undefined)
  const original = demo()
  const pair = pairedExperiment(conditions()[1].spec, 80)
  const saved = addPair(original, pair, 0)
  assert.equal(saved.runs.length, 4)
  assert.equal(saved.active, 2)
  assert.deepEqual(saved.runs.slice(0, 2), original.runs)
  assert.notEqual(saved.runs[2].group, saved.runs[0].group)
  assert.equal(saved.runs[2].group, saved.runs[3].group)
  assert.deepEqual(saved.runs[2].world, pair.baseline)
  assert.deepEqual(saved.runs[3].world, pair.relaxed)
  assert.deepEqual(loadLab(saveLab(saved)), saved)
})
