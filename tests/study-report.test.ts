import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { restore } from '../src/core/snapshot.ts'
import reference from '../benchmarks/v2/endpoints.json' with { type: 'json' }
import { trajectory } from '../scripts/knowledge-proof.ts'
import { rowFor } from '../src/core/batch.ts'
import type { Row } from '../src/core/batch.ts'

// A production study is an integration check. Never regenerate the benchmark or
// select successful seeds in order to pass a frequency threshold.
test('the study uses the original 100 pairs, reports every hit and saves auditable examples', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-study-'))
  execFileSync(process.execPath, ['scripts/study.ts', '--out', dir], { stdio: 'pipe' })
  const data = async (...path: string[]) => readFile(join(dir, ...path), 'utf8')
  const summary = JSON.parse(await data('summary.json'))
  assert.equal(summary.seeds.length, 100)
  assert.equal(summary.conditions.length, 5)
  const text = await data('report.md')
  assert.match(text, /进入候选/)
  assert.match(text, /无法|不能|不足以/)
  for (const condition of summary.conditions) {
    const { id, examples } = condition
    const { runs }: { runs: Row[] } = JSON.parse(await data(id, 'sensitivity.json'))
    assert.deepEqual(
      runs.map((r) => r.seed),
      summary.seeds,
    )
    assert.equal((await data(id, 'pairs.csv')).trimEnd().split('\n').length, 101)
    const archive = gunzipSync(await readFile(join(dir, id, 'worlds.ndjson.gz')))
      .toString()
      .trimEnd()
      .split('\n')
    assert.equal(archive.length, 100)
    if (id === 'primary' || id === 'agenda') {
      for (const line of archive) {
        const { seed, baseline, relaxed } = JSON.parse(line)
        const key = id === 'primary' ? 'primary' : 'agenda'
        assert.deepEqual(
          { seed, baseline: trajectory(baseline), relaxed: trajectory(relaxed) },
          reference[key].seeds[seed],
        )
      }
    }
    const sample = JSON.parse(archive[47])
    assert.equal(sample.seed, 47)
    for (const key of ['baseline', 'relaxed']) {
      const w = sample[key]
      assert.equal(w.config.seed, 47)
      assert.deepEqual(restore(JSON.stringify(w)), w)
    }
    const hits = runs.filter((r) => r.baseline.hit || r.relaxed.hit)
    assert.deepEqual(
      examples.map((e: { seed: number }) => e.seed),
      hits.map((r) => r.seed),
    )
    for (const { seed, folder } of examples) {
      assert.ok(text.includes(id + '/' + folder + '/comparison.json'))
      const baseline = restore(await data(id, folder, 'baseline.snapshot.json'))
      const relaxed = restore(await data(id, folder, 'relaxed.snapshot.json'))
      const phrase = condition.observation.mode === 'literal' ? condition.observation.phrase : undefined
      assert.deepEqual(rowFor({ baseline, relaxed }, { phrase }), runs[seed])
    }
  }
  const verify = () =>
    execFileSync(process.execPath, ['scripts/audit-study.ts', '--dir', dir], {
      stdio: 'pipe',
      encoding: 'utf8',
    })
  const expected = JSON.parse(await data('audit.json'))
  assert.deepEqual(JSON.parse(verify()), expected)
  assert.equal(expected.worlds, 1000)
  assert.ok(expected.deliveries > 1000)
  const filename = join(dir, 'primary', 'sensitivity.json')
  const fake = JSON.parse(await data('primary', 'sensitivity.json'))
  fake.runs[0].relaxed.distortion = 1
  await writeFile(filename, JSON.stringify(fake))
  assert.throws(verify)
})
