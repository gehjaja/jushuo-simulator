import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { restore } from '../src/society/snapshot.ts'
import { current } from '../src/society/metrics.ts'

test('inquiry CLI emits traceable pairs, no early choices at the last step and verifiable replay books', () => {
  const out = mkdtempSync(join(tmpdir(), 'jushuo-inquiry-'))
  assert.doesNotThrow(() => execFileSync(process.execPath, ['scripts/inquiry.ts', '--quick', '--out', out]))
  const text = (f: string) => readFileSync(join(out, f), 'utf8')
  const csv = (f: string) => {
    const [header, ...rows] = text(f)
      .trim()
      .split('\n')
      .map((l) => l.split(','))
    return rows.map((row) => Object.fromEntries(header.map((key, i) => [key, +row[i]])))
  }
  const first = csv('replication.csv')
  assert.deepEqual(
    first.map((r) => r.seed),
    [0, 1, 2, 3, 4],
  )
  assert.equal(first[3].eligible, 0)
  assert.equal(first[3].D_minus_C, 0)
  const timing = csv('timing.csv')
  const all = csv('confirmation.csv')
  assert.equal(all.length, 5)
  assert.equal(all[0].seed, 30000)
  const ids = all.filter((r) => r.eligible).map((r) => r.seed)
  for (const fork of [2, 5, 8, 11]) {
    const group = timing.filter((r) => r.fork === fork)
    assert.deepEqual(
      group.map((r) => r.seed),
      ids,
    )
    if (fork === 11) assert.ok(group.every((r) => r.D_minus_C === 0 && r.D_minus_A === 0))
  }
  const summary = JSON.parse(text('summary.json'))
  assert.equal(summary.confirmation.count, ids.length)
  assert.equal(summary.confirmation.allMean, all.reduce((a, r) => a + r.D_minus_C, 0) / all.length)
  assert.ok(text('report.md').includes('快速检查'))
  for (const [id, n] of [
    ['A', 30],
    ['D', 1],
  ] as const)
    assert.equal(current(restore(text(id + '.json'))).acting, n)
})
