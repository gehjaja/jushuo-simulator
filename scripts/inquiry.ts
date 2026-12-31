import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { advance, createSociety } from '../src/society/engine.ts'
import { arms, conditions, inquiryWorld, runInquiry } from '../src/society/inquiry.ts'
import {
  exampleInquiry,
  historyTable,
  inquiryReport,
  peopleTable,
  saveInquiry,
} from '../src/society/inquiry-record.ts'
import { current } from '../src/society/metrics.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
import {
  difference,
  inquiryTable,
  measure,
  pairs,
  summarizeInquiry,
  type Measurement,
} from '../src/society/inquiry-study.ts'

const {
  values: { out, quick },
} = parseArgs({ options: { out: { type: 'string' }, quick: { type: 'boolean', default: false } } })
const root = out ?? (quick ? 'results/inquiry-quick' : 'results/inquiry')
const save = (name: string, text: string) => writeFile(join(root, name), text)
const actor = 9,
  topic = 0
const times = [2, 5, 8, 11]
const setup = (seed: number) =>
  advance(
    createSociety({
      scenario: 'morning',
      seed,
      population: 30,
      density: 0.2,
      duration: 12,
      firstSpeaker: 0,
      audience: 'neighbors',
      rules: { checking: 0 },
    }),
    2,
  )

await mkdir(root, { recursive: true })
const start = setup(1115)
const demo = runInquiry(start, actor, topic)
const example = measure(start, actor, topic)
await save('start.json', serialize(start, true))
for (const [key, seed] of [
  ['inquiry', 1115],
  ['reverse', 30296],
  ['offset', 30746],
  ['temporary', 30050],
] as const) {
  const { start: base, view } = exampleInquiry(seed)
  const trial = key === 'inquiry' ? demo : runInquiry(base, actor, topic)
  assert.deepEqual(base, setup(seed))
  await save(key + '.json', saveInquiry(base, view))
  await save(key + '.md', inquiryReport(trial, view))
  await save(key === 'inquiry' ? 'people.csv' : key + '.csv', peopleTable(trial, view))
  await save(key + '-steps.csv', historyTable(trial, view))
}
for (const a of arms) {
  const w = inquiryWorld(demo, a, 12)
  const file = serialize(w, true)
  assert.deepEqual(restore(file), w)
  assert.equal(w.commands.length, 1)
  assert.deepEqual(current(inquiryWorld(demo, a, 3)).people, current(inquiryWorld(demo, 'A', 3)).people)
  assert.equal(current(w).acting, example.arms[a].acting)
  await save(a + '.json', file)
}

const replication: Measurement[] = [],
  confirmation: Measurement[] = [],
  timing: Measurement[] = []
for (let seed = 0; seed < (quick ? 5 : 100); seed++) replication.push(measure(setup(seed), actor, topic))
await save('replication.csv', inquiryTable(replication))
console.log('已复核原样本', replication.length, '组。')
for (let seed = 30000; seed < (quick ? 30005 : 31000); seed++) {
  let w = setup(seed)
  const row = measure(w, actor, topic)
  confirmation.push(row)
  if (row.eligible) {
    // Advance the untouched autonomous prefix, never one of the treated worlds.
    timing.push(row)
    for (const t of times.slice(1)) {
      w = advance(w, t)
      assert.equal(w.commands.length, 0)
      const at = measure(w, actor, topic)
      assert.equal(at.eligible, true)
      if (t === 11)
        for (const [a, b] of pairs) {
          const gap = difference(at, a, b)
          assert.deepEqual([gap.delta, gap.more, gap.fewer, gap.exposure, gap.first], [0, 0, 0, 0, null])
        }
      timing.push(at)
    }
  }
  if (confirmation.length % 100 === 0) console.log('新样本已完成', confirmation.length, '组。')
}
const primary = (rows: Measurement[]) => summarizeInquiry(rows, 'C', 'D')
const block = (rows: Measurement[]) =>
  Object.fromEntries(pairs.map(([a, b]) => [b + '–' + a, summarizeInquiry(rows, a, b)]))
const byTime = times.map((fork) => {
  const at = timing.filter((r) => r.fork === fork)
  assert.deepEqual(
    at.map((x) => x.seed),
    confirmation.filter((x) => x.eligible).map((x) => x.seed),
  )
  return { fork, ...block(at) }
})
const eligible = confirmation.filter((r) => r.eligible)
const different = eligible.map((r) => difference(r, 'C', 'D'))
const sum = (f: (r: (typeof different)[number]) => number) => different.reduce((s, x) => s + f(x), 0)
const movements = {
  fewer: sum((x) => x.fewer),
  more: sum((x) => x.more),
  exposure: sum((x) => x.exposure),
  exposureNet: sum((x) => x.exposureNet),
  moreSeeds: eligible.filter((_, i) => different[i].more > 0).map((r) => r.seed),
  sameAfterEarlierDifference: sum((x) => Number(x.delta === 0 && x.first !== null)),
}
const summary = {
  design: { actor, topic, config: start.config, times, quick },
  example,
  replication: primary(replication),
  confirmation: primary(confirmation),
  original: block(replication),
  newSeeds: block(confirmation),
  byTime,
  movements,
}
await save('confirmation.csv', inquiryTable(confirmation))
await save('timing.csv', inquiryTable(timing))
await save('summary.json', JSON.stringify(summary, null, 2) + '\n')

const fmt = (v: number | null) => (v === null ? '—' : v.toFixed(2))
const line = (label: string, r: ReturnType<typeof primary>) =>
  '| ' +
  [
    label,
    r.count + ' / ' + r.total,
    fmt(r.mean),
    fmt(r.sd),
    r.interval ? r.interval.map(fmt).join(' 至 ') : '—',
    r.lower,
    r.same,
    r.higher,
    fmt(r.allMean),
  ].join(' | ') +
  ' |'
const head = [
  '| 条件 | 已读 / 总组数 | 已读均差 | 配对标准差 | 近似 95% 区间 | 减少 | 持平 | 增加 | 全样本均差 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
]
const s = summary.confirmation
const level = (a: (typeof arms)[number]) =>
  fmt(eligible.reduce((n, x) => n + x.arms[a].acting, 0) / eligible.length)
const lines = [
  '# 口述和可核验转发，会带来相同的选择吗？',
  '',
  ...(quick ? ['> 快速检查，每批仅五组。请运行完整实验后再解读。', ''] : []),
  '在 30 人的早八剧本中，固定第 2 步结束时的 9 号居民。每组只有一次手动交流，没有人被指定出勤或缺席。第 3 步末收到回执，第 4 步才可能影响判断。其他居民不会自主查档。初始消息只在发言人和联系人间传递。',
  '',
  '## 主要对照',
  '',
  '统计第 12 步的缺席人数，差值为 D（带签转发）减 C（口头转告）。两种情况下查证人都能核验原件，后续是否转发由居民自行决定。负数表示带签转发时缺席人数较少。',
  '',
  ...head,
  line('原样本 0–' + replication.at(-1)!.seed, summary.replication),
  line('新样本 30000–' + confirmation.at(-1)!.seed, s),
  '',
  '新样本中有 ' +
    (s.total - s.count) +
    ' 组在起点尚未读到消息，四条路径均保持自主，差值为零。方向列和标准差只计已读组。区间按种子内的配对差计算，为均值加减 1.96 倍标准误。',
  '',
  '新样本的已读组中，平均每组缺席人数在 C 为 ' +
    level('C') +
    '，在 D 为 ' +
    level('D') +
    '。从 C 到 D，合计有 ' +
    movements.fewer +
    ' 人次从缺席改为到课，' +
    movements.more +
    ' 人次从到课改为缺席，后者分布在 ' +
    movements.moreSeeds.length +
    ' 组。另有 ' +
    movements.exposure +
    ' 人次仅在一侧已读，贡献了 ' +
    movements.exposureNet +
    ' 人次的净差。未读没有算作到课。',
  '',
  '总人数相同也可能经历不同的过程。在末步总缺席人数持平的 ' +
    s.same +
    ' 组中，有 ' +
    movements.sameAfterEarlierDifference +
    ' 组曾出现至少一名两边都已读、行动不同的居民。',
  '',
  '## 拆开不同的交流方式',
  '',
  ...arms.map((id) => '- ' + id + ' ' + conditions[id].name + '。' + conditions[id].detail + '。'),
  '',
  ...head,
  ...Object.entries(summary.newSeeds).map(([pair, r]) => line(pair, r)),
  '',
  'B 仍允许邻居观察当事人的行动，也允许当事人说起其他消息。C 的口述仍标明出处，收件人只把它当作普通证词。D 的原样转述可直接核验。每一次比较包含后续自主选择带来的全部连锁变化。',
  '',
  '## 如果再晚几步查证',
  '',
  '只比较新样本第 2 步已读的同一批人，以下每组都从未受人工干预的时间线重新分支。表中差值都是 D 减 C。',
  '',
  ...head,
  ...byTime.map((r) => line('第 ' + r.fork + ' 步', primary(timing.filter((row) => row.fork === r.fork)))),
  '',
  '第 11 步才发起时，回执应在终局决策后才投递。所有分支的末步行动和知晓人群已逐人核对。',
  '',
  '## 回放和复核',
  '',
  '在「实验存档」中导入以下回放。种子 1115 是上一版个案，不纳入统计。其余三组看过完整新样本后挑选，只用于解释数字，不另作检验。',
  '',
  '- [早八示例 1115](./inquiry.json) · [逐人明细](./people.csv) · [查证人判断](./inquiry.md)。对照 A 与 D，观察回执送达和改变行动的先后。',
  '- [反向个案 30296](./reverse.json) · [逐人明细](./reverse.csv) · [王浩的判断](./reverse.md)。比较 A 和 D，检查一个没有收到本次回执的人。',
  '- [相反选择 30746](./offset.json) · [逐人明细](./offset.csv) · [单步判断](./offset.md)。比较 C 和 D，查看一组内相互抵消的行动。',
  '- [终局持平 30050](./temporary.json) · [逐步明细](./temporary-steps.csv) · [分歧峰值](./temporary.md)。比较 C 和 D，点击分歧峰值，观察哪些差异在终局前消失。',
  '',
  '也可以直接导入种子 1115 的[起点](./start.json)或任意一条时间线。',
  '',
  ...arms.map(
    (a) =>
      '- [' +
      a +
      ' ' +
      conditions[a].name +
      '](./' +
      a +
      '.json) · 末步缺席 ' +
      example.arms[a].acting +
      ' 人。',
  ),
  '',
  '[原样本](./replication.csv) · [新样本](./confirmation.csv) · [同一批人的时机对照](./timing.csv) · [全部汇总](./summary.json)',
  '',
  '运行 npm run society:inquiry 可从头复算。列名 acting 为缺席人数，known 为已读，doubt 为不信却缺席，reached 为收到这一回执或其同源说法的人数，held 为步末记忆中仍保有本次签名的人数。D_minus_C 等列为配对差，more 和 fewer 按两边都已读者分别计数，exposure 与 exposure_net 为知晓范围变化的人数和净贡献，first 为首次出现可比较行动分歧的步数，空白表示未观察到。',
  '',
  '运行 `npm run audit:inquiry` 可通过常规居民操作逐组重建并核对数据。该核对与实验共享仿真引擎，单独计算到达人数、持签、逐人分歧和汇总。',
  '',
  '早八剧本中，仍有效的反对签名使相信停课的概率成为 1.5%，从众项权重乘以 0.24。签名还会影响信任和后续转述。这些属于模型设定。结果不能据此外推现实社会中的查证效果。回执到达某人和此人后来改变决定也不构成单一路径的因果证明。',
  '',
]
await save('report.md', lines.join('\n'))
console.log('D 减 C', JSON.stringify(s))
