import { strict as assert } from 'node:assert'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { book } from '../src/society/snapshot.ts'
import { batchPoint, inquiryTable, type BatchPlan } from '../src/society/inquiry-study.ts'
import { planFor } from '../src/society/inquiry-catalog.ts'
import { saveRecipe, openRecipe, discrepancy, recipeName } from '../src/society/inquiry-recipe.ts'

const w = advance(
  createSociety({ ...JSON.parse(readFileSync('experiments/society-custom.json', 'utf8')), seed: 17 }),
  2,
)
const original = apply(w, { role: 'god' }, { type: 'rules', patch: { pressure: 0.73 } })
const plan: BatchPlan = {
  base: book(original),
  topic: 0,
  actor: 3,
  first: 200000,
  total: 10,
  setting: 'resume',
}
const rows = Array.from({ length: plan.total }, (_, i) => batchPoint(plan, i))
const make = () => saveRecipe(plan, 'D', 'B', rows)

test('a portable experiment carries the initial rules, timed edits, four-arm data and the selected order', () => {
  const file = make()
  const copy = openRecipe(file)
  assert.deepEqual(copy.plan, plan)
  assert.equal(copy.left, 'D')
  assert.equal(copy.right, 'B')
  assert.equal(copy.start.issues[0].claim, '渡轮今晚提前收班')
  assert.equal(copy.start.rules.pressure, 0.73)
  assert.equal(copy.start.rules.checking, 0.06)
  assert.equal(copy.expected, inquiryTable(rows))
  const fresh = rows.map((_, i) => batchPoint(copy.plan, i))
  assert.equal(discrepancy(copy.expected, fresh), null)
  assert.equal(saveRecipe(copy.plan, copy.left, copy.right, fresh), file)
  assert.notEqual(recipeName(planFor('natural')), recipeName(planFor('fixed')))
  assert.notEqual(recipeName(planFor('fixed')), recipeName(planFor('pressure')))
  assert.equal(file.includes('"people"'), false)
  assert.equal(file.includes('"memory"'), false)
})
test('imported results are only expectations, with the first disagreement attributed to one seed and field', () => {
  const altered = structuredClone(rows)
  altered[4].arms.B.reached++
  const copy = openRecipe(saveRecipe(plan, 'C', 'D', altered))
  assert.deepEqual(discrepancy(copy.expected, rows), { seed: 200004, field: 'B_reached' })
  assert.throws(() => discrepancy(copy.expected, rows.slice(1)))
})
test('invalid replays, out-of-range seeds, actions and malformed measurement files are rejected before running', () => {
  const file = JSON.parse(make())
  const change = (patch: object) => JSON.stringify({ ...file, plan: { ...file.plan, ...patch } })
  for (const patch of [
    { first: -1 },
    { total: 0 },
    { first: 4294967290 },
    { total: 1001 },
    { actor: 24 },
    { topic: 1 },
    { setting: 'toString' },
    { setting: ['keep'] },
    { seed: 7 },
    { base: { ...plan.base, tick: 14 } },
  ]) {
    assert.throws(() => openRecipe(change(patch)))
  }
  for (const patch of [
    { format: 'other' },
    { left: 'B' },
    { right: 'X' },
    { rows: [] },
    { expected: file.expected.replace('200000,', '=0,') },
    { expected: file.expected.replace('200000,', '200001,') },
    { expected: null },
  ]) {
    assert.throws(() => openRecipe(JSON.stringify({ ...file, ...patch })))
  }
  const moved = apply(
    original,
    { role: 'resident', id: 3 },
    { type: 'move', actor: 3, move: { topic: 0, talk: 'silent' } },
  )
  assert.throws(() => openRecipe(change({ base: book(moved) })), /居民操作/)
  assert.throws(() => saveRecipe(plan, 'C', 'C', rows))
  assert.throws(() => saveRecipe(plan, 'A', 'B', rows.slice(0, 3)))
})
test('the CLI reproduces the complete import and reports changed measurements with an unsuccessful exit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jushuo-inquiry-'))
  const path = join(dir, 'batch.json')
  const output = join(dir, 'copy.csv')
  writeFileSync(path, make())
  const run = () =>
    spawnSync(process.execPath, ['scripts/replay-inquiry.ts', path, '--out', output], { encoding: 'utf8' })
  const success = run()
  assert.equal(success.status, 0, success.stderr)
  assert.equal(readFileSync(output, 'utf8'), inquiryTable(rows))
  assert.match(success.stdout, /10 组.*一致/)
  const changed = structuredClone(rows)
  changed[2].arms.D.known--
  writeFileSync(path, saveRecipe(plan, 'D', 'B', changed))
  const bad = run()
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /200002.*D_known/)
})
