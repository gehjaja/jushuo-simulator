// Exploratory, paired positional checks. Neither run selection nor the
// registered statistic depends on the output of this script.
import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import archive from '../experiments/knowledge-results.json' with { type: 'json' }
import { conditions } from '../src/conditions.ts'
import { arms } from '../src/core/batch.ts'
import { pairedExperiment, type Pair } from '../src/core/experiment.ts'
import { planAudience, rosters } from '../src/core/knowledge.ts'
import { validateRules } from '../src/core/world.ts'
import { prepare, runCell, type Design } from '../src/coverage.ts'
import { primaryCell, blocks } from '../src/coverage-run.ts'
import { saveJSON } from './runner.ts'
import { removalEffects, writeRemovals } from './interventions.ts'

const [, original, shifted, disabled, transfer] = conditions()
const base = prepare(original.spec)
const controls = [shifted, disabled, transfer].map((c) => ({
  id: c.id,
  title: c.title,
  design: prepare(c.spec),
}))
const words = validateRules({}).evolution.responses
const activities = base.spec.config.agenda!
const orders = words.flatMap((a) =>
  words.filter((b) => b !== a).map((b) => [a, b, words.find((c) => c !== a && c !== b)!]),
)
export const permutations = [false, true].flatMap((swap) =>
  orders.map((responses, i) => ({
    id: 'order-' + (i + (swap ? orders.length : 0) + 1),
    swap,
    responses,
  })),
)

export function variation(seed: number, order: (typeof permutations)[number]): Pair {
  const audiences = planAudience({
    ...base.spec.config,
    seed,
    knowledge: { mode: 'independent', coverage: 0.5 },
  })
  // Move the list with its own activity. Re-drawing by position would change
  // the treatment as well as the order of equally plausible choices.
  const indices = order.swap ? [1, 0, 2, 3] : [0, 1, 2, 3]
  const agenda = indices.map((i) => activities[i])
  const pair = pairedExperiment(
    {
      ...base.spec,
      config: {
        ...base.spec.config,
        agenda,
        knowledge: { mode: 'manual', audiences: indices.map((i) => audiences[i]) },
      },
      rules: { evolution: { responses: order.responses } },
    },
    seed,
  )
  const expected = indices.map((i) => audiences[i])
  for (const k of arms) assert.deepEqual(rosters(pair[k]), expected)
  return pair
}

function record(pair: Pair, design: Design) {
  const hit = (key: (typeof arms)[number]) =>
    pair[key].messages.find((m) => m.parent !== null && m.impact === design.claim)?.id ?? null
  return { baseline: hit('baseline'), relaxed: hit('relaxed') }
}

export function checksFor(seed: number) {
  const variants = permutations.map((order) => ({ id: order.id, ...record(variation(seed, order), base) }))
  const checks = controls.map((c) => ({
    id: c.id,
    ...record(runCell(c.design, primaryCell, seed), c.design),
  }))
  return { seed, cases: [...variants, ...checks] }
}
type Check = ReturnType<typeof checksFor>

export function aggregateChecks(samples: Check[]) {
  const n = samples.length
  if (!n || new Set(samples.map((s) => s.seed)).size !== n) throw new Error('种子重复或样本为空')
  const descriptions = [
    ...permutations.map((o) => ({
      id: o.id,
      title: (o.swap ? '体能训练在前' : '夜跑在前') + ' · ' + o.responses.join('、'),
    })),
    ...controls.map(({ id, title }) => ({ id, title })),
  ]
  const conditions = descriptions.map(({ id, title }, index) => {
    const onlyA: number[] = [],
      onlyB: number[] = [],
      both: number[] = [],
      baseline: number[] = [],
      relaxed: number[] = []
    for (const run of samples) {
      const record = run.cases[index]
      assert.equal(record.id, id)
      const a = record.baseline !== null,
        b = record.relaxed !== null
      if (a) baseline.push(run.seed)
      if (b) relaxed.push(run.seed)
      if (a && b) both.push(run.seed)
      else if (a) onlyA.push(run.seed)
      else if (b) onlyB.push(run.seed)
    }
    return {
      id,
      title,
      baseline,
      relaxed,
      onlyA,
      onlyB,
      both,
      neither: n - both.length - onlyA.length - onlyB.length,
    }
  })
  const orders = conditions.slice(0, permutations.length)
  function sensitivity(counts: number[]) {
    return { min: Math.min(...counts), max: Math.max(...counts) }
  }
  function stability(arm: (typeof arms)[number]) {
    const sets = orders.map((o) => new Set(o[arm]))
    const some = samples.filter((s) => sets.some((list) => list.has(s.seed))).map((s) => s.seed)
    const every = some.filter((seed) => sets.every((list) => list.has(seed)))
    return { ...sensitivity(orders.map((o) => o[arm].length)), some, every }
  }
  const delta = orders.map((c) => c.relaxed.length - c.baseline.length)
  return {
    n,
    permutations: orders.length,
    baseline: stability('baseline'),
    relaxed: stability('relaxed'),
    differences: { ...sensitivity(delta), positive: delta.filter((d) => d > 0).length },
    conditions,
  }
}

function render(summary: ReturnType<typeof aggregateChecks>) {
  const { n, permutations, baseline: a, relaxed: b, differences: d, conditions } = summary
  const range = (r: { min: number; max: number }) => r.min + '–' + r.max
  const lines = [
    '# 换个顺序，结果还成立吗？',
    '',
    '这是看到原始主检验之后的补充检查。固定种子 100–1099，每项活动的知情名单保持不变。枚举两项同时同地活动的两种排列与三种处置词的六种排列。不同排列使用相同的 ' +
      n +
      ' 对种子。',
    '',
    '## 结果',
    '',
    '- “学校取消夜跑”在 A 中每千次传出 **' +
      range(a) +
      '** 次，在 B 中传出 **' +
      range(b) +
      '** 次。' +
      permutations +
      ' 种排列中，B 多于 A 的有 ' +
      d.positive +
      ' 种，B 减 A 的次数范围为 ' +
      range(d) +
      '。',
    '- 至少一种排列传出的种子数为 A ' +
      a.some.length +
      '、B ' +
      b.some.length +
      '。所有排列均传出的为 A ' +
      a.every.length +
      '、B ' +
      b.every.length +
      '。同一个随机数可能对应不同的活动或动词，因此不能用一个命中种子代表所有排列。',
    '',
    '## 每种排列与三个对照',
    '',
    '| 条件 | A | B | 仅 A | 仅 B | 均有 | 均无 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...conditions.map(
      (c) =>
        '| ' +
        [
          c.title,
          c.baseline.length,
          c.relaxed.length,
          c.onlyA.length,
          c.onlyB.length,
          c.both.length,
          c.neither,
        ].join(' | ') +
        ' |',
    ),
    '',
    '第一行为主检验的原始选项顺序。最后三行各改动一个条件，均使用原始顺序。文化馆组观察“文化馆取消合唱排练”，事件与活动文字都不同，但可选规则、活动数量和顺序相同。它用于检查机制迁移，不构成独立证据。',
    '',
    '以上世界与主检验共用种子，不合并样本量，不据此改选主检验或报告新的显著性。',
    '',
    '[命中种子与配对结果](summary.json) · [逐对结果](seeds.csv)',
    '',
    '另见[移除一条日程后，传言消失，失真率也会下降吗？](interventions.md)。这项检查只使用主检验原始顺序下实际传出目标说法的分支。',
    '',
  ]
  return lines.join('\n')
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string', default: 'results/robustness' } } })
  const dir = resolve(values.out)
  const { start, count } = blocks.holdout
  const samples: Check[] = []
  for (let seed = start; seed < start + count; seed++) {
    samples.push(checksFor(seed))
    if (samples.length % 200 === 0) console.log(samples.length, '/', count)
  }
  const result = aggregateChecks(samples)
  for (const k of arms)
    assert.deepEqual(result.conditions[0][k], archive.series.holdout.cells['independent-50'][k].seeds)
  const csv = ['seed,condition,baseline_first_message,relaxed_first_message']
  for (const { seed, cases } of samples)
    for (const c of cases) csv.push([seed, c.id, c.baseline ?? '', c.relaxed ?? ''].join(','))
  await mkdir(dir, { recursive: true })
  const effects = removalEffects(base, result.conditions[0])
  await writeRemovals(dir, effects)
  await saveJSON(join(dir, 'summary.json'), { ...result, removals: effects.summary })
  await writeFile(join(dir, 'seeds.csv'), csv.join('\n') + '\n')
  await writeFile(join(dir, 'report.md'), render(result))
  console.log('完成', samples.length, '个种子的选项顺序检查与三个对照，报告保存在', dir)
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
