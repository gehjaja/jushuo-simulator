import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { prepare } from '../src/coverage.ts'
import { conditions } from '../src/conditions.ts'
import { blocks } from '../src/coverage-run.ts'
import { inRange } from '../src/core/world.ts'
import { readScenario, saveJSON } from './runner.ts'
import { generateKnowledge, exportCase } from './generate-knowledge.ts'
import { auditKnowledge } from './audit-knowledge.ts'
import { writeup } from './knowledge-report.ts'

const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    mode: { type: 'string' },
    coverage: { type: 'string' },
    scenario: { type: 'string' },
    out: { type: 'string' },
    start: { type: 'string' },
    count: { type: 'string' },
    activity: { type: 'string' },
    response: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})
async function run() {
  if (values.help) {
    console.log(
      'npm run knowledge -- [--out 输出目录] [--scenario 场景.json] [--start 起始种子] [--count 种子数] [--activity 日程序号] [--response 处置词序号]',
    )
    console.log(
      '无参数时运行固定方案。修改输入后默认从种子 0 开始跑 100 对 × 12 种条件。日程和处置词从 0 编号。',
    )
    console.log(
      '单对复盘另用 --seed 种子 [--mode independent|bundle] [--coverage 知情百分比]，不与 --start 或 --count 混用。',
    )
    return
  }
  const custom = Object.keys(values).some((key) => key !== 'out')
  const scenario = values.scenario === undefined ? conditions()[1] : await readScenario(values.scenario)
  const design = prepare(scenario.spec, Number(values.activity ?? 0), Number(values.response ?? 0))
  if (scenario.phrase && scenario.phrase !== design.claim)
    console.log('仅观察所选活动和处置词，忽略场景 target')
  if (scenario.spec.config?.knowledge) console.log('按实验重新分配日程，保留原始场景文件')
  if (values.seed !== undefined) {
    if (values.start !== undefined || values.count !== undefined)
      throw new Error('单对复盘不能与批量种子参数混用')
    const seed = inRange(Number(values.seed), 0, 4294967295)
    const mode = values.mode ?? 'independent'
    if (mode !== 'bundle' && mode !== 'independent') throw new Error('分配方式应为 bundle 或 independent')
    const percent = inRange(Number(values.coverage ?? 50), 0, 100)
    const output = resolve(values.out ?? 'results/knowledge-cases/' + mode + '-' + percent + '-' + seed)
    const row = await exportCase(output, design, { mode, percent }, seed)
    console.log(
      '种子',
      seed,
      '·',
      design.claim,
      '· A 收到',
      row.baseline.received,
      '人，B 收到',
      row.relaxed.received,
      '人。文件保存在',
      output,
    )
    return
  }
  if (values.mode !== undefined || values.coverage !== undefined)
    throw new Error('指定日程分配方式或知情比例时请提供 --seed')
  const count = inRange(Number(values.count ?? 100), 1, 10000)
  const start = inRange(Number(values.start ?? 0), 0, 4294967296 - count)
  const output = resolve(values.out ?? (custom ? 'results/knowledge-custom' : 'results/knowledge'))
  const result = await generateKnowledge(output, design, custom ? { custom: { start, count } } : blocks)
  const checks = await auditKnowledge(output)
  await saveJSON(join(output, 'audit.json'), checks)
  await writeFile(join(output, 'report.md'), writeup(result, design, checks))
  console.log(
    '已核对',
    checks.pairs,
    '对、',
    checks.deliveries,
    '次投递和',
    checks.interventions,
    '次移除日程重跑',
  )
  for (const [group, block] of Object.entries(result.series)) {
    const cell = block.cells['independent-50']
    console.log(
      group,
      '· 逐项知情 50% ·',
      result.claim,
      '· A / B 命中',
      cell.baseline.hits,
      cell.relaxed.hits,
      '· 每分支',
      cell.n,
    )
  }
  console.log('实验报告', join(output, 'report.md'))
}
run().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
})
