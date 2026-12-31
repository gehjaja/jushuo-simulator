import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { restore } from '../src/society/snapshot.ts'
import { current } from '../src/society/metrics.ts'
import { openInquiry } from '../src/society/inquiry-record.ts'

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
  for (const [name, seed] of [
    ['inquiry', 1115],
    ['reverse', 30296],
    ['offset', 30746],
    ['temporary', 30050],
  ] as const) {
    const data = openInquiry(text(name + '.json'))
    assert.equal(data.start.config.seed, seed)
    assert.ok(text('report.md').includes('./' + name + '.json'))
    assert.ok(text(name + '.md').includes('暂停推测同伴'))
  }
  assert.equal(text('people.csv').trim().split('\n').length, 31)
  assert.ok(text('reverse.md').includes('0.4314'))
  for (const [id, n] of [
    ['A', 30],
    ['D', 1],
  ] as const)
    assert.equal(current(restore(text(id + '.json'))).acting, n)
  const verify = () =>
    execFileSync(process.execPath, ['scripts/audit-inquiry.ts', '--quick', '--out', out], { stdio: 'pipe' })
  assert.match(verify().toString(), /通过/)
  const steps = text('temporary-steps.csv')
  const points = steps.split('\n')
  const peak = points[6].split(',')
  assert.equal(peak[4], '7')
  peak[points[0].split(',').indexOf('switched')] = '0'
  points[6] = peak.join(',')
  writeFileSync(join(out, 'temporary-steps.csv'), points.join('\n'))
  assert.throws(verify, /temporary-steps/)
  writeFileSync(join(out, 'temporary-steps.csv'), steps)
  const lines = text('confirmation.csv').split('\n')
  const cells = lines[1].split(',')
  cells[lines[0].split(',').indexOf('C_reached')] = '31'
  lines[1] = cells.join(',')
  writeFileSync(join(out, 'confirmation.csv'), lines.join('\n'))
  assert.throws(verify, /C_reached/)
})

test('the environment sensitivity sweep pairs an unchanged prefix and treats natural checking separately', () => {
  const out = mkdtempSync(join(tmpdir(), 'jushuo-transfer-'))
  execFileSync(process.execPath, ['scripts/inquiry-sensitivity.ts', '--quick', '--out', out])
  const text = (name: string) => readFileSync(join(out, name), 'utf8')
  const read = (name: string) => {
    const [header, ...values] = text(name + '.csv')
      .trim()
      .split('\n')
    return values.map((line) => {
      const cells = line.split(',')
      return Object.fromEntries(header.split(',').map((key, i) => [key, +cells[i]]))
    })
  }
  const base = read('fixed')
  const resume = read('resume')
  assert.equal(base.length, 5)
  for (const name of ['fixed', 'resume', 'peers', 'pressure', 'quiet', 'natural']) {
    const rows = read(name)
    assert.deepEqual(
      rows.map((r) => r.seed),
      [40000, 40001, 40002, 40003, 40004],
    )
    if (name !== 'natural')
      assert.deepEqual(
        rows.map((r) => r.eligible),
        base.map((r) => r.eligible),
      )
    if (name === 'quiet')
      assert.ok(
        rows.every(
          (r) =>
            !r.D_minus_C &&
            !r.D_minus_C_more &&
            !r.D_minus_C_fewer &&
            !r.D_minus_C_exposure &&
            !r.D_minus_C_first,
        ),
      )
  }
  const summary = JSON.parse(text('summary.json'))
  const diffs = resume.map((x, i) => x.D_minus_C - base[i].D_minus_C)
  assert.equal(summary.interaction.count, base.filter((r) => r.eligible).length)
  assert.equal(summary.interaction.allMean, diffs.reduce((a, b) => a + b, 0) / 5)
  assert.equal(summary.results.natural.total, 5)
  assert.ok(text('report.md').includes('快速检查'))
  const verify = () =>
    execFileSync(process.execPath, ['scripts/audit-inquiry.ts', '--sensitivity', '--quick', '--out', out], {
      stdio: 'pipe',
    })
  assert.match(verify().toString(), /通过/)
  const broken = JSON.parse(text('summary.json'))
  broken.interaction.allMean = 12345
  writeFileSync(join(out, 'summary.json'), JSON.stringify(broken))
  assert.throws(verify, /allMean/)
})
