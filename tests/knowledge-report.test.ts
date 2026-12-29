import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { gunzipSync, gzipSync } from 'node:zlib'
import { restore } from '../src/core/snapshot.ts'
import { auditKnowledge } from '../scripts/audit-knowledge.ts'
import { conditions } from '../src/conditions.ts'
import { runCell, prepare, cellKey, designCells, inspect } from '../src/coverage.ts'
import { summarizeCell } from '../src/coverage-stats.ts'
import { createStudy } from '../src/custom-study.ts'

test('time slicing and structured cloning cannot change custom results or publish partial runs', () => {
  const job = { design: prepare(conditions()[1].spec), start: 215, count: 3 }
  const burst = createStudy(structuredClone(job))(Infinity)
  assert.equal(burst.kind, 'finished')
  const advance = createStudy(job)
  for (let i = 1; i < job.count * designCells.length; i++)
    assert.deepEqual(advance(0), { kind: 'progress', completed: i })
  assert.deepEqual(advance(0), structuredClone(burst))
  const single = burst.result.report.series.custom.cells['independent-50']
  assert.deepEqual(single.relaxed.seeds, [216, 217])
  assert.equal(burst.result.csv.trim().split('\n').length, 37)
  assert.equal(burst.result.report.primary, null)
})

test('the CLI accepts a new activity, writes 12 cells, and has an observer independent of simulation code', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-proof-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const read = (name: string) => readFile(join(dir, name), 'utf8')
  execFileSync(process.execPath, [
    'scripts/knowledge.ts',
    '--scenario',
    'experiments/culture.json',
    '--start',
    '79',
    '--count',
    '3',
    '--out',
    dir,
  ])
  const report = JSON.parse(await read('summary.json'))
  const raw = JSON.parse(await read('scenario.json'))
  assert.equal(report.claim, '文化馆取消合唱排练')
  assert.equal(report.primary, null)
  assert.equal(raw.config.name, '文化馆')
  assert.equal(raw.target, undefined)
  assert.equal(report.series.custom.count, 3)
  const design = prepare(conditions()[4].spec)
  const browser = createStudy({ design, start: 79, count: 3 })(Infinity)
  assert.equal(browser.kind, 'finished')
  assert.deepEqual(browser.result.report, report)
  assert.equal(browser.result.csv, await read('pairs.csv'))
  for (const cell of designCells) {
    const rows = [79, 80, 81].map((seed) => {
      const p = runCell(design, cell, seed)
      return {
        seed,
        baseline: inspect(p.baseline, design).counts,
        relaxed: inspect(p.relaxed, design).counts,
      }
    })
    assert.deepEqual(report.series.custom.cells[cellKey(cell)], summarizeCell(rows))
  }
  assert.equal((await read('pairs.csv')).trim().split('\n').length, 37)
  assert.match(await read('report.md'), /文化馆取消合唱排练/)
  const audited = await auditKnowledge(dir)
  assert.equal(audited.worlds, 72)
  assert.ok(audited.interventions > 0)
  const original = restore(await read('examples/custom/relaxed.snapshot.json'))
  const removed = restore(await read('examples/custom/without.snapshot.json'))
  assert.equal(original.config.seed, 80)
  assert.equal(removed.config.seed, 80)
  assert.equal(removed.config.knowledge?.mode, 'manual')
  const sample = join(dir, 'examples/custom/without.snapshot.json')
  const rawSample = await readFile(sample, 'utf8')
  const edited = JSON.parse(rawSample)
  edited.residents.find((resident: { agenda?: unknown }) => resident.agenda).agenda = []
  await writeFile(sample, JSON.stringify(edited))
  await assert.rejects(auditKnowledge(dir))
  await writeFile(sample, rawSample)
  await auditKnowledge(dir)
  const file = join(dir, 'proof.ndjson.gz')
  const lines = gunzipSync(await readFile(file))
    .toString()
    .trim()
    .split('\n')
  assert.equal(lines.length, 3)
  const switched = JSON.parse(lines[0])
  for (const level of [20, 40, 50, 60, 80]) {
    const lists = switched.cells['independent-' + level].audiences
    ;[lists[2], lists[3]] = [lists[3], lists[2]]
  }
  await writeFile(file, gzipSync([JSON.stringify(switched), ...lines.slice(1)].join('\n') + '\n'))
  await assert.rejects(auditKnowledge(dir))
  const row = JSON.parse(lines[0])
  row.traces[0].messages[1][3] = 999
  lines[0] = JSON.stringify(row)
  await writeFile(file, gzipSync(lines.join('\n') + '\n'))
  await assert.rejects(auditKnowledge(dir))
  await rm(file)
  await assert.rejects(auditKnowledge(dir), { code: 'ENOENT' })
})

test('selecting a seed and coverage exports a replayable exact-target case without changing the sweep', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-case-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const read = (name: string) => readFile(join(dir, name), 'utf8')
  const cli = (...params: string[]) =>
    execFileSync(process.execPath, ['scripts/knowledge.ts', '--out', dir, ...params], { stdio: 'pipe' })
  cli('--seed', '216', '--mode', 'independent', '--coverage', '50')
  const design = prepare(conditions()[1].spec)
  const expected = runCell(design, { mode: 'independent', percent: 50 }, 216)
  assert.deepEqual(restore(await read('baseline.snapshot.json')), expected.baseline)
  assert.deepEqual(restore(await read('relaxed.snapshot.json')), expected.relaxed)
  assert.deepEqual(
    restore(await read('relaxed.without.snapshot.json')),
    inspect(expected.relaxed, design).counter,
  )
  const input = JSON.parse(await read('scenario.json'))
  assert.equal(input.impactTarget, '学校取消夜跑')
  assert.equal(input.config.seed, 216)
  const report = JSON.parse(await read('comparison.json'))
  assert.equal(report.observation.mode, 'impact')
  assert.equal(report.branches[1].match.actor, 17)
  const changed = JSON.parse(await read('relaxed.without.comparison.json'))
  assert.equal(changed.knowledgeChanges[0].name, '顾然')
  assert.equal(changed.firstDivergence.tick, 4)
  assert.throws(() => cli('--seed', '80', '--count', '2'))
  assert.throws(() => cli('--mode', 'nonsense'))
  assert.throws(() => cli('--coverage', '101'))
})
