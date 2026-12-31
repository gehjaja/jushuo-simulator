import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import {
  difference,
  inquiryTable,
  measure,
  paired,
  summarizeInquiry,
  type Measurement,
} from '../src/society/inquiry-study.ts'
import type { Policy, Society } from '../src/society/types.ts'

const {
  values: { out, quick },
} = parseArgs({ options: { out: { type: 'string' }, quick: { type: 'boolean', default: false } } })
const root = out ?? (quick ? 'results/inquiry-sensitivity-quick' : 'results/inquiry-sensitivity')
const save = (file: string, content: string) => writeFile(join(root, file), content)
const contexts = ['fixed', 'resume', 'pressure', 'peers', 'quiet', 'natural'] as const
type Context = (typeof contexts)[number]
const designs: Record<Context, { name: string; when: 'init' | 'after'; rules: Partial<Policy> }> = {
  fixed: { name: '主实验设定', when: 'init', rules: { checking: 0 } },
  resume: { name: '第 2 步后恢复自主查证', when: 'after', rules: { checking: 0.055 } },
  pressure: { name: '第 2 步后社会压力减半', when: 'after', rules: { pressure: 0.45 } },
  peers: { name: '第 2 步后停止推测同伴', when: 'after', rules: { peerEvidence: 'none' } },
  quiet: { name: '第 2 步后停止自主分享', when: 'after', rules: { sharing: 0 } },
  natural: { name: '从开局允许自主查证', when: 'init', rules: { checking: 0.055 } },
}
const data = Object.fromEntries(contexts.map((k) => [k, [] as Measurement[]])) as Record<
  Context,
  Measurement[]
>
const start = (seed: number, rules: Partial<Policy>) =>
  advance(createSociety({ scenario: 'morning', seed, audience: 'neighbors', rules }), 2)
function condition(w: Society, key: Context) {
  const d = designs[key]
  if (key === 'fixed') return w
  if (d.when === 'init') return start(w.config.seed, d.rules)
  return apply(w, { role: 'god' }, { type: 'rules', patch: d.rules })
}

await mkdir(root, { recursive: true })
const count = quick ? 5 : 1000
const first = 40000
const contrast: number[] = []
const changes = ['seed,eligible,fixed_D_minus_C,resume_D_minus_C,interaction']
for (let seed = first; seed < first + count; seed++) {
  const base = start(seed, designs.fixed.rules)
  for (const key of contexts) {
    const w = condition(base, key)
    if (designs[key].when === 'after') {
      assert.deepEqual(w.people, base.people)
      assert.deepEqual(w.messages, base.messages)
    }
    const result = measure(w, 9, 0)
    data[key].push(result)
    if (key !== 'natural') assert.equal(result.eligible, data.fixed.at(-1)!.eligible)
    if (key === 'quiet') {
      const gap = difference(result, 'C', 'D')
      assert.deepEqual(
        [gap.more, gap.fewer, gap.exposure, gap.exposureNet, gap.delta, gap.first],
        [0, 0, 0, 0, 0, null],
      )
    }
  }
  const fixed = data.fixed.at(-1)!
  const a = difference(fixed, 'C', 'D').delta
  const b = difference(data.resume.at(-1)!, 'C', 'D').delta
  changes.push([seed, Number(fixed.eligible), a, b, b - a].join(','))
  if (fixed.eligible) contrast.push(b - a)
  else assert.equal(a + b, 0)
  if ((seed - first + 1) % 100 === 0) console.log('环境复核', seed - first + 1, '/', count)
}
const results = Object.fromEntries(contexts.map((k) => [k, summarizeInquiry(data[k], 'C', 'D')])) as Record<
  Context,
  ReturnType<typeof paired>
>
const interaction = paired(contrast, count)
for (const key of contexts) await save(key + '.csv', inquiryTable(data[key]))
await save('interaction.csv', changes.join('\n') + '\n')
await save(
  'summary.json',
  JSON.stringify({ first, count, quick, designs, results, interaction }, null, 2) + '\n',
)
const fmt = (v: number | null) => (v === null ? '—' : v.toFixed(2))
const interval = (v: ReturnType<typeof paired>) => v.interval?.map(fmt).join(' 至 ') ?? '—'
const lines = [
  '# 允许其他人自主查证，带签转发的差异还会有多大？',
  '',
  ...(quick ? ['> 快速检查，只运行了五组。请使用完整样本解释结果。', ''] : []),
  '这组补充实验在看到主实验结果后设计。另取种子 ' +
    first +
    '–' +
    (first + count - 1) +
    '，每组沿用 30 人的早八剧本、局部首发、居民 9、第 2 步发起和第 12 步统计。只比较同一种子内的差异。D 是带签转发，C 是口头转告，两边都由当事人取得可核验回执，之后由居民自行决定是否转发。',
  '',
  '## 环境改变前后的配对差',
  '',
  '前五项从完全相同的第 2 步末开始，查证前的经历相同。每次仅调整列出的规则。最后一项从开局起使用默认查证倾向，已读组可能不同，单列供参考。',
  '',
  '| 环境与明细 | 已读 / 总组数 | 已读均差 D 减 C | 近似 95% 区间 | 减少 | 相同 | 增加 | 全样本均差 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...contexts.map((key) => {
    const s = results[key]
    return (
      '| ' +
      [
        '[' + designs[key].name + '](./' + key + '.csv)',
        s.count + ' / ' + s.total,
        fmt(s.mean),
        interval(s),
        s.lower,
        s.same,
        s.higher,
        fmt(s.allMean),
      ].join(' | ') +
      ' |'
    )
  }),
  '',
  '差值为 D 减 C 的缺席人数，负数表示带签转发的世界缺席较少。未读组不换人，四条路径都维持自主，贡献零差。区间由种子内的配对差均值加减 1.96 倍标准误得到。',
  '',
  '## 恢复自主查证带来的变化',
  '',
  '每个种子先算 D 减 C，再用恢复查证时的差值减去持续关闭时的差值。在同一批 ' +
    interaction.count +
    ' 个已读组里，均值为 **' +
    fmt(interaction.mean) +
    ' 人**，近似 95% 区间为 ' +
    interval(interaction) +
    ' 人。' +
    interaction.higher +
    ' 组向正方向变化，' +
    interaction.same +
    ' 组持平，' +
    interaction.lower +
    ' 组向负方向变化。包括未读组的均值为 ' +
    fmt(interaction.allMean) +
    ' 人。',
  '',
  '恢复查证指把自主查证倾向从 0 调到 0.055，个人实际查证机会还受怀疑程度、证据和冷却时间影响。社会压力减半为 0.90 调至 0.45。停止推测同伴时，原有群体预期逐渐回到 50%，发言仍可作为个人证据。停止分享时逐人核对了 C、D 的末步选择、已读范围和历次行动分歧，均一致。',
  '',
  '[逐种子差中差](./interaction.csv) · [规则和统计](./summary.json)',
  '',
  '这是对规则敏感性的检验。签名同时影响证据、后续传播、信任和社会压力。结果不能用来估计现实中的查证效果。运行 `npm run society:sensitivity` 可复算，方案见 `experiments/inquiry-sensitivity.md`。',
  '',
]
await save('report.md', lines.join('\n'))
console.log('恢复自主查证的差中差', JSON.stringify(interaction))
