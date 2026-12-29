import { strict as assert } from 'node:assert'
import { isDeepStrictEqual } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { arms, type Arm } from '../src/core/batch.ts'
import type { World } from '../src/core/types.ts'
import { measure } from '../src/core/metrics.ts'
import { runCell, inspect, type Design } from '../src/coverage.ts'
import { primaryCell } from '../src/coverage-run.ts'

// Independent integer accounting. Each mismatched core slot costs 1,750 bp per
// delivery. Classify changes before rounding either arm to its display precision.
function account(w: World) {
  const root = w.topics[0]
  const delivered = w.messages.filter((m) => m.parent !== null)
  assert.ok(delivered.length)
  const items = { event: 0, time: 0, location: 0, impact: 0, modifiers: 0, hops: 0 }
  for (const m of delivered) {
    for (const key of ['event', 'time', 'location', 'impact'] as const) if (m[key] !== root[key]) items[key]++
    items.modifiers += Math.min(4, Math.max(0, m.modifiers.length - root.modifiers.length))
    items.hops += Math.min(10, m.hop)
  }
  const basisPoints =
    1750 * (items.time + items.event + items.impact + items.location) +
    500 * items.modifiers +
    100 * items.hops
  const deliveries = delivered.length
  const { distortion, reached, deliveries: expected } = measure(w)
  assert.equal(expected, deliveries)
  assert.equal(distortion, Math.round(basisPoints / deliveries) / 10000)
  return { deliveries, reached, ...items, basisPoints, distortion }
}

function deliveryPaths(w: World) {
  return w.messages.map((m) => [m.tick, m.from, m.to, m.parent])
}

function compare(design: Design, arm: Arm, seed: number) {
  const world = runCell(design, primaryCell, seed)[arm]
  const { counts, counter } = inspect(world, design)
  assert.ok(counter && counts.first !== null)
  const first = world.messages[counts.first]
  const replacement = counter.messages.find((m) => m.from === first.from && m.tick === first.tick)
  const before = account(world)
  const after = account(counter)
  const sameRoutes = isDeepStrictEqual(deliveryPaths(world), deliveryPaths(counter))
  const change = after.basisPoints * before.deliveries - before.basisPoints * after.deliveries
  const effect = change > 0 ? 'higher' : change < 0 ? 'lower' : 'same'
  const sameOtherTerms = (['event', 'location', 'impact', 'modifiers', 'hops'] as const).every(
    (k) => before[k] === after[k],
  )
  const timeOnlyIncrease = sameRoutes && sameOtherTerms && after.time > before.time
  return {
    seed,
    arm,
    tick: first.tick,
    actor: first.from,
    name: world.residents[first.from].name,
    mutation: replacement?.mutation ?? null,
    impact: counts.instead,
    gone: counts.alternate === null,
    sameRoutes,
    timeOnlyIncrease,
    effect,
    before,
    after,
  }
}

export function removalEffects(design: Design, hits: Record<Arm, number[]>) {
  const rows = arms
    .flatMap((arm) => {
      assert.equal(hits[arm].length, new Set(hits[arm]).size)
      return hits[arm].map((seed) => compare(design, arm, seed))
    })
    .sort((a, b) => a.seed - b.seed)
  function totals(arm: Arm) {
    const selected = rows.filter((r) => r.arm === arm)
    const count = (key: string) => selected.filter((r) => r.effect === key).length
    return { higher: count('higher'), same: count('same'), lower: count('lower') }
  }
  const summary = {
    baseline: totals('baseline'),
    relaxed: totals('relaxed'),
    worlds: rows.length,
    seeds: new Set(rows.map((r) => r.seed)).size,
    gone: rows.filter((r) => r.gone).length,
    sameRoutes: rows.filter((r) => r.sameRoutes).length,
    timeOnlyIncrease: rows.filter((r) => r.timeOnlyIncrease).length,
  }
  return { rows, summary }
}

// Only the fixed campus study is rendered here. CSV includes the numerators
// needed to reproduce the comparison without trusting the rounded percentages.
export async function writeRemovals(dir: string, { summary: s, rows }: ReturnType<typeof removalEffects>) {
  const terms = [
    'deliveries',
    'reached',
    'event',
    'time',
    'location',
    'impact',
    'modifiers',
    'hops',
    'basisPoints',
    'distortion',
  ] as const
  const sides = ['before', 'after'] as const
  const csv = [
    [
      'seed',
      'arm',
      'tick',
      'actor',
      'gone',
      'sameRoutes',
      'effect',
      'timeOnlyIncrease',
      ...sides.flatMap((k) => terms.map((t) => k + '_' + t)),
    ].join(','),
  ]
  for (const r of rows)
    csv.push(
      [
        r.seed,
        r.arm,
        r.tick,
        r.actor,
        +r.gone,
        +r.sameRoutes,
        r.effect,
        +r.timeOnlyIncrease,
        ...sides.flatMap((k) => terms.map((t) => r[k][t])),
      ].join(','),
    )
  await writeFile(join(dir, 'interventions.csv'), csv.join('\n') + '\n')
  const pct = (value: number) => (value * 100).toFixed(2) + '%'
  const first = rows[0]
  const other = rows.filter((r) => r.effect === 'same' && r.mutation === '后果推断')
  const time = rows.filter((r) => r.timeOnlyIncrease && r.mutation === '时间偏移')
  const lines = [
    '# 目标说法消失，整体失真率也会下降吗？',
    '',
    `这是查看主检验结果后追加的描述性检查。取逐项分配、半数事前知情、原始候选顺序的全部命中分支。每个分支仅移除最先推断出“学校取消夜跑”者的夜跑日程，用相同种子重跑。${s.worlds} 个分支来自 ${s.seeds} 个不同种子。两边都命中的种子各有两行，不能当作独立样本。`,
    '',
    `目标说法在 ${s.gone} 次重跑中消失。平均失真率上升 **${s.baseline.higher + s.relaxed.higher} 次**，持平 **${s.baseline.same + s.relaxed.same} 次**，下降 **${s.baseline.lower + s.relaxed.lower} 次**。${s.sameRoutes} 次重跑的整棵投递树都与之前相同，逐条对照了步号、发送人、接收人和父消息。`,
    '',
    '| 原分支 | 上升 | 持平 | 下降 |',
    '| --- | ---: | ---: | ---: |',
    ...arms.map((k, i) => `| ${i ? 'B · 80%' : 'A · 20%'} | ${s[k].higher} | ${s[k].same} | ${s[k].lower} |`),
    '',
    '## 变化来自哪里',
    '',
    `- ${time.length} 次重跑中，首位推断者改写了时间。影响仍与原文不同，又多了时间偏差。投递路径、其余三个槽位的偏差数、修饰词和跳数的总计分都没有改变。`,
    `- ${other.length} 次重跑中，首位推断者选择了其他活动的后果，整体失真率持平。槽位评分只计算哪些字段发生变化，不评估两种后果的严重程度。`,
    '',
    '一次投递中，每个偏离的核心槽位增加 1,750 个基点，每个多出的修饰词增加 500 个基点（至多 4 个），每一跳增加 100 个基点（至多 10 跳）。不计投放本身。升降按总基点除以投递数的精确比值比较。表格中的百分比按网页精度显示。',
    '',
  ]
  if (first) {
    const { before: x, after: y } = first
    lines.push(
      `按种子升序，首例为种子 ${first.seed} 的 ${first.arm === 'baseline' ? 'A' : 'B'} 分支。${first.name}在 T+${first.tick} 改用“${first.mutation}”。有时间偏差的投递从 ${x.time} 条变为 ${y.time} 条。总计分从 ${x.basisPoints} 变为 ${y.basisPoints} 个基点，投递数分别为 ${x.deliveries} 和 ${y.deliveries}。平均失真率从 ${pct(x.distortion)} 变为 ${pct(y.distortion)}。`,
      '',
    )
  }
  lines.push(
    '## 每次重跑',
    '',
    '| 种子 | 分支 | 步号 | 首位推断者 | 同一步改写 | 新影响 | 时间偏差条数 | 原失真率 | 移除后 |',
    '| ---: | --- | ---: | --- | --- | --- | ---: | ---: | ---: |',
    ...rows.map(
      (r) =>
        `| ${r.seed} | ${r.arm === 'baseline' ? 'A' : 'B'} | ${r.tick} | ${r.name} | ${r.mutation ?? '无'} | ${r.impact ?? '未发出'} | ${r.before.time} → ${r.after.time} | ${pct(r.before.distortion)} | ${pct(r.after.distortion)} |`,
    ),
    '',
    '这些重跑专门针对已经命中的路径，不能据此估计任意移除一条日程的平均效果。',
    '',
    '[下载逐项计分和投递数](interventions.csv) · [换序与其他对照](report.md)',
    '',
    '用 `npm run knowledge -- --seed 216 --mode independent --coverage 50` 可重建首例。改动种子即可复盘其他行。',
    '',
  )
  await writeFile(join(dir, 'interventions.md'), lines.join('\n'))
}
