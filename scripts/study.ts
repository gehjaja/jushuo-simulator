import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'
import { auditStudy } from './audit-study.ts'
import { scenarioFile } from '../src/conditions.ts'
import { pairedExperiment } from '../src/core/experiment.ts'
import { arms, rowFor } from '../src/core/batch.ts'
import { saveJSON, sweep, writeExample, writeSweep } from './runner.ts'
import {
  reference,
  studyScenarios,
  verifyInitial,
  validateDesign,
  verifyBranchRates,
} from './study-design.ts'
import { createStudyReport, type StudyRun } from './study-report.ts'

const { values } = parseArgs({ options: { out: { type: 'string', default: 'results/study' } } })
const dir = resolve(values.out)
await mkdir(dir, { recursive: true })
const ref = await reference()
const results: StudyRun[] = []
const percent = (n: number) => (100 * n).toFixed(2) + '%'
const populations = new Map<number, string>()

for (const scenario of studyScenarios()) {
  const { id, title } = scenario
  const folder = join(dir, id)
  const records: string[] = []
  const report = sweep(scenario, ref.seeds, (seed, before, pair, row) => {
    validateDesign(scenario, before)
    records.push(JSON.stringify({ seed, ...pair }))
    verifyBranchRates(pair, ref)
    const population = JSON.stringify(before.residents.map(({ agenda, ...person }) => person))
    if (id === 'primary') {
      verifyInitial(before, ref)
      populations.set(seed, population)
    } else assert.ok(population === populations.get(seed), '居民或关系与主检验不一致，种子 ' + seed)
    for (const k of arms) {
      const result = row[k]
      assert.ok(!result.initial)
      if (!result.first) continue
      assert.equal(result.first.origin, 'rule')
      assert.ok(result.first.trace.every((m) => m.mutation !== '自定义改写' && m.mutation !== '模型改写'))
      assert.equal(result.first.trace.at(-1)?.hop, result.first.trace.length - 1)
    }
  })
  await writeSweep(folder, report)
  await writeFile(join(folder, 'worlds.ndjson.gz'), gzipSync(records.join('\n') + '\n', { level: 4 }))
  await saveJSON(join(folder, 'scenario.json'), scenarioFile(scenario))
  const { baseline: a, relaxed: b, paired: p } = report
  console.log(
    title,
    '· 命中',
    a.hits,
    b.hits,
    '· 仅 A / 仅 B / 均有 / 均无',
    p.onlyA,
    p.onlyB,
    p.both,
    p.neither,
    '· 平均失真',
    percent(a.meanDistortion),
    percent(b.meanDistortion),
  )
  const examples: StudyRun['examples'] = []
  for (const row of report.runs) {
    if (!row.baseline.hit && !row.relaxed.hit) continue
    const { seed } = row
    const pair = pairedExperiment(scenario.spec, seed)
    assert.deepEqual(rowFor(pair, { phrase: scenario.phrase }), row)
    const name = examples.length ? 'seed-' + seed : 'first'
    await writeExample(join(folder, name), pair, scenario.phrase)
    examples.push({ seed, folder: name })
  }
  results.push({ id, title, report, examples })
}
const { markdown, summary } = createStudyReport(results, ref)
await saveJSON(join(dir, 'summary.json'), summary)
const audit = await auditStudy(dir)
await saveJSON(join(dir, 'audit.json'), audit)
console.log('已从原始快照独立核对', audit.worlds, '个分支、', audit.deliveries, '次投递')
await writeFile(join(dir, 'report.md'), markdown)
console.log('已完成全部条件，报告保存在', join(dir, 'report.md'))
