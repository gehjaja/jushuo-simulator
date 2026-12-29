import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { pairedExperiment } from '../src/core/experiment.ts'
import { arms } from '../src/core/batch.ts'
import { inRange } from '../src/core/world.ts'
import { audit, original, readScenario, sweep, writeExample, writeSweep } from './runner.ts'

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    seeds: { type: 'string', default: '0' },
    seed: { type: 'string' },
    scenario: { type: 'string' },
    event: { type: 'string' },
    target: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})
const percent = (n: number) => (n * 100).toFixed(2) + '%'

async function run() {
  if (values.help) {
    console.log(
      'node scripts/campus.ts [--event 原文 | --scenario 场景.json] [--target 观察词句] [--seed 示例种子] [--seeds 配对组数] [--out 输出目录]',
    )
    return
  }
  if (values.event !== undefined && values.scenario !== undefined)
    throw new Error('请在 --event 与 --scenario 中选一种输入')
  const count = inRange(Number(values.seeds), 0, 10000)
  const seed = values.seed === undefined ? undefined : inRange(Number(values.seed), 0, 4294967295)
  const scenario =
    values.scenario !== undefined
      ? await readScenario(values.scenario)
      : values.event !== undefined
        ? { spec: { event: values.event }, phrase: undefined }
        : original
  const phrase = values.target ?? scenario.phrase
  const exactImpact = values.target === undefined && scenario.exactImpact
  const dir = resolve(
    values.out ??
      (values.scenario || values.event || values.seed || values.target ? 'results/custom' : 'results'),
  )
  const pair = pairedExperiment(scenario.spec, seed)
  audit(pair)
  const results = await writeExample(dir, pair, phrase, exactImpact)
  console.log('《据说》双分支对照  ·  Seed', results.config.seed, ' · ', results.original)
  console.log('观察目标', results.observation.phrase, '·', results.observation.mode)
  const first = results.firstDivergence
  if (first)
    console.log('首个决策差异  T+' + first.tick, first.name, first.left?.reason, '→', first.right?.reason)
  for (const key of arms) {
    const { name, metrics: m, rules, milestones, trace, match } = results[key]
    const verdict = !match
      ? '未出现'
      : match.origin === 'input'
        ? '投放时已有'
        : match.origin === 'custom'
          ? '自定义替换产生'
          : '出现'
    console.log(
      ' \n' +
        name +
        ' · 篡改倾向 ' +
        percent(rules.mutation) +
        ' · ' +
        verdict +
        '“' +
        results.observation.phrase +
        '”',
    )
    console.table({
      到达率: percent(m.reach),
      平均失真率: percent(m.distortion),
      槽位偏离度: percent(m.slotDeviation),
      版本树变异占比: percent(m.changedShare),
      版本数: m.variants.length,
      平均信任变化: m.trustChange,
    })
    for (const p of milestones) console.log('  T+' + p.tick, p.name, '·', p.title, '｜', p.text)
    if (trace.length) console.log('  传播链  ' + trace.map((m) => m.to).join(' → '))
    if (match) console.log('  触达', match.audience, '人 · 终局记忆保留', match.retained, '人')
  }
  if (count) {
    const report = sweep(
      { spec: scenario.spec, phrase, exactImpact },
      Array.from({ length: count }, (_, i) => i),
    )
    await writeSweep(dir, report)
    console.log('配对种子 0 至', count - 1, '· 各组均已核验初始状态、完整快照与中途回放')
    console.table(
      arms.map((k) => {
        const r = report[k]
        return {
          分支: k,
          篡改: percent(r.mutation),
          新增命中: r.hits,
          原文已有: r.initial,
          再次传递: r.relayed,
          终局保留: r.retained,
          平均失真: percent(r.meanDistortion),
          平均到达: percent(r.meanReach),
          平均版本: r.meanVersions,
        }
      }),
    )
  }
  console.log('已校验对照报告与快照，文件保存在', dir)
}

run().catch((e) => {
  console.error(e instanceof Error ? e.message : '实验失败')
  process.exitCode = 1
})
