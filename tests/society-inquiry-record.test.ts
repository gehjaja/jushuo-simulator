import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { runInquiry } from '../src/society/inquiry.ts'
import * as records from '../src/society/inquiry-record.ts'

const start = advance(createSociety({ seed: 1115, audience: 'neighbors', rules: { checking: 0 } }), 2)
const view = { topic: 0, actor: 9, fork: 2, tick: 6, left: 'D', right: 'C', focus: 1 } as const

test('compact return paths preserve actor, inspected person, cursor and direction, never trusting a cached outcome', () => {
  const file = records.saveInquiry(start, view)
  assert.ok(file.length < 1500)
  assert.ok(!file.includes('"messages"'))
  const read = records.openInquiry(file)
  assert.deepEqual(read, { start, view })
  for (const patch of [
    { topic: 1 },
    { actor: 1 },
    { fork: 4 },
    { left: 'Z' },
    { left: 'C' },
    { tick: 1 },
    { tick: 15 },
    { focus: 30 },
    { focus: -1 },
    { tick: null },
    { forged: 10 },
  ]) {
    const data = JSON.parse(file)
    Object.assign(data.view, patch)
    assert.throws(() => records.openInquiry(JSON.stringify(data)))
  }
  assert.throws(() => records.openInquiry(JSON.stringify({ ...JSON.parse(file), outcome: 30 })))
})
test('the issue opens before a possible reading, and a branch keeps only commands through the selected point', () => {
  const future = apply(advance(start, 5), { role: 'god' }, { type: 'publish', topic: 0 })
  assert.deepEqual(records.branchAt(future, 2), start)
  assert.deepEqual(records.branchAt(start, 5), advance(start, 5))
  assert.equal(records.branchAt(future, 5).commands.length, 1)
  assert.throws(() => records.branchAt(start, 12))
  assert.equal(records.defaultInquiry(future, 9, 0, 0).fork, 1)
  assert.equal(records.defaultInquiry(future, 9, 0, 12).fork, 11)
  assert.equal(records.defaultInquiry(future, 1, 0, 2).actor, 1)
})
test('exports reflect the selected tick and never treat an unread slot as a negative choice', () => {
  const run = runInquiry(start, 9)
  const data = records
    .peopleTable(run, { ...view, tick: 2 })
    .trim()
    .split('\n')
  assert.equal(data.length, 31)
  const header = data[0].split(',')
  const row = Object.fromEntries(data[2].split(',').map((v, i) => [header[i], v]))
  assert.equal(row.left_state, 'unread')
  assert.equal(row.right_state, 'unread')
  assert.equal(row.first_action_gap, '')
  assert.equal(row.right_arrival, '')
  assert.equal(row.right_belief, '')
  assert.equal(row.resident, '1')
  const report = records.inquiryReport(run, { ...view, left: 'A', right: 'D', tick: 12 })
  assert.match(report, /赵一诺/)
  assert.match(report, /29 人/)
  assert.match(report, /第 4 步/)
  const early = records.inquiryReport(run, { ...view, tick: 2 })
  assert.ok(!early.includes('第 4 步'))
})
test('plain markdown is safe for imported statements containing markup and tables', () => {
  const s = advance(
    createSociety({
      scenario: 'custom',
      custom: { claim: '| <b>触发</b> [伪装](data:x)', truth: true, yes: 'x|y', no: 'z', fact: 'abc' },
    }),
    2,
  )
  const text = records.inquiryReport(runInquiry(s, 9), view)
  assert.ok(!text.includes('<b>') && !text.includes('[伪装]('))
})

test('the text report shows local choices, cues, thresholds and the one-step limit of the probes', () => {
  const { start, view } = records.exampleInquiry(30296)
  const run = runInquiry(start, view.actor, view.topic)
  const md = records.inquiryReport(run, view)
  for (const item of ['王浩', '方远', '暂停推测同伴', '0.6044', '0.4314', '0.5457', '只重算当前一步'])
    assert.ok(md.includes(item), item)
  const past = records.inquiryReport(run, { ...view, tick: 2 })
  assert.ok(!past.includes('0.6044') && !past.includes('方远'))
})

test('a tied endpoint retains the first peak and the number of distinct people who differed without showing future decisions', async () => {
  const { compareAt } = await import('../src/society/inquiry.ts')
  const { start, view } = records.exampleInquiry(30050)
  const run = runInquiry(start, view.actor)
  const pair = compareAt(run, 'C', 'D', 12)
  assert.equal(pair.flow.net, 0)
  assert.equal(pair.flow.exposure.length, 1)
  assert.deepEqual(
    pair.history.map((t) => t.switched),
    [0, 0, 0, 1, 6, 17, 16, 11, 5, 1, 0],
  )
  assert.equal(pair.peak?.tick, 7)
  assert.equal(pair.peak?.switched, 17)
  assert.equal(pair.history.at(-1)?.ever, 22)
  assert.equal(pair.first.length, 22)
  const past = compareAt(run, 'C', 'D', 6)
  assert.equal(past.peak?.tick, 6)
  assert.equal(past.history.at(-1)?.ever, 6)
  assert.equal(compareAt(run, 'C', 'D', 3).peak, null)
  assert.equal(view.left, 'C')
  const lines = records
    .historyTable(run, { ...view, tick: 6 })
    .trimEnd()
    .split('\n')
  assert.equal(lines.length, 6)
  assert.equal(lines.at(-1)!.split(',')[4], '6')
  const md = records.inquiryReport(run, view)
  assert.ok(md.includes('第 7 步') && md.includes('17 人') && md.includes('22 人'))
  assert.ok(!records.inquiryReport(run, { ...view, tick: 6 }).includes('第 7 步'))
  const reverse = compareAt(run, 'D', 'C', 12)
  for (const [i, item] of reverse.history.entries()) {
    const f = pair.history[i]
    assert.equal(item.net + f.net, 0)
    assert.equal(item.net, item.more - item.fewer + item.exposureNet)
    assert.equal(item.left, f.right)
    assert.equal(item.right, f.left)
    assert.equal(item.ever, f.ever)
  }
})
