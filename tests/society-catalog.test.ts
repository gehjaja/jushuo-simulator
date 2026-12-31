import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import {
  batchPoint,
  difference,
  inquiryTable,
  reviewRows,
  summarizeInquiry,
} from '../src/society/inquiry-study.ts'
import * as catalog from '../src/society/inquiry-catalog.ts'

function read(id: string) {
  return readFileSync('benchmarks/inquiry/' + id + '.csv', 'utf8')
}
test('all eight measurement archives round-trip with the right actor, timing and independent endpoint checks', () => {
  let n = 0
  for (const key of catalog.datasets) {
    const text = read(key)
    const { plan, rows } = catalog.readSample(key, text)
    assert.equal(inquiryTable(rows), text)
    n += rows.length
    assert.equal(plan.actor, 9)
    assert.equal(plan.topic, 0)
    assert.equal(plan.base.tick, 2)
    for (const i of [0, Math.floor(plan.total / 2), plan.total - 1])
      assert.deepEqual(batchPoint(plan, i), rows[i])
    if (key === 'confirmation') {
      assert.deepEqual(
        reviewRows(rows, 'C', 'D', 'offset').map((r) => r.seed),
        [30746, 30849, 30853],
      )
      assert.equal(reviewRows(rows, 'C', 'D', 'transient').length, 66)
      const stats = summarizeInquiry(rows, 'C', 'D')
      assert.deepEqual([stats.count, stats.lower, stats.same, stats.higher], [822, 745, 77, 0])
    }
    if (key === 'quiet') assert.ok(rows.every((r) => !difference(r, 'C', 'D').delta))
  }
  assert.equal(n, 7100)
})
test('selection verifies the stored endpoints, rejecting changed rows, swapped samples or invalid ranges', () => {
  const { plan, rows } = catalog.readSample('confirmation', read('confirmation'))
  const row = rows[746]
  const w = catalog.inspectSample(plan, row)
  assert.equal(w.config.seed, 30746)
  assert.equal(w.tick, 2)
  assert.throws(
    () =>
      catalog.inspectSample(
        plan,
        rows.find((r) => !r.eligible)!,
      ),
    /未读/,
  )
  row.arms.D.acting += 1
  assert.throws(() => catalog.inspectSample(plan, row), /一致/)
  assert.throws(() => catalog.readSample('confirmation', read('replication')))
  const text = read('confirmation')
  assert.throws(() => catalog.readSample('confirmation', text.replace('30001,9', '30000,9')))
  assert.throws(() => catalog.readSample('confirmation', text.replace('D_minus_C,', 'D_minus_B,')))
  assert.throws(() => catalog.readSample('confirmation', text.replace('30001,9', '30001,5')))
  assert.throws(() => catalog.readSample('confirmation', text.replace('30001,9', '30001,=HYPERLINK')))
})
