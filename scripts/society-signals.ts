// A descriptive follow-up on the original 100 seeds. The held-out comparison
// is left intact. In each cell, match every A row to the previous results.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { setup } from '../src/society/scenarios.ts'
import { createSociety } from '../src/society/engine.ts'
import {
  launch,
  progress,
  report,
  markdown,
  resumeComparison,
  saveComparison,
} from '../src/society/parallel.ts'
import { pairedCSV, summaryText, type Study } from '../src/society/study-report.ts'
import { playTrial, summarize, trial } from '../src/society/study.ts'
import type { Settings } from '../src/society/types.ts'

const root = 'results/society-signals'
const {
  values: { existing },
} = parseArgs({ options: { existing: { type: 'boolean' } } })
const run = (...args: string[]) =>
  execFileSync(process.execPath, ['scripts/society.ts', ...args], { stdio: 'inherit' })
const seeds = Array.from({ length: 100 }, (_, i) => i)
const rows: string[] = []
const observations: string[] = []
const files: string[] = []
const pct = (v: number) => (100 * v).toFixed(2) + '%'

async function cell(local: boolean, checking: number) {
  const original = local ? 'results/society-local' : 'results/society'
  if (!existing && !existsSync(join(original, 'pairs.csv'))) {
    if (local) run('--config', 'experiments/society-local.json', '--out', original)
    else run()
  }
  const dir = (local ? 'local' : 'full') + (checking === 0 ? '-unchecked' : '')
  const out = join(root, dir)
  const input: Settings = { scenario: 'morning', audience: local ? 'neighbors' : 'all', rules: { checking } }
  const config = join(out, 'config.json')
  if (!existing) {
    await mkdir(out, { recursive: true })
    await writeFile(config, JSON.stringify(input, null, 2) + '\n')
    run('--config', config, '--plan', 'signals', '--out', out)
  }
  const read = (path: string) => readFile(join(out, path), 'utf8')
  assert.deepEqual(JSON.parse(await read('config.json')), input)
  const { seed: _, ...design } = setup(input)
  const data: Study = JSON.parse(await read('summary.json'))
  const [sample] = data.samples
  assert.deepEqual(data.seeds, seeds)
  assert.equal(data.samples.length, 1)
  assert.deepEqual(sample.design, design)
  assert.equal(sample.plan, 'signals')
  assert.equal(sample.fork, 0)
  const csv = await read('pairs.csv')
  const [header, ...body] = (await readFile(join(original, 'pairs.csv'), 'utf8')).trimEnd().split('\n')
  const [hdr, ...lines] = csv.trimEnd().split('\n')
  assert.equal(hdr, header)
  const fields = hdr.split(',')
  const column = (key: string) => {
    const i = fields.indexOf(key)
    assert.ok(i >= 0)
    return i
  }
  const index = column('seed')
  const arm = checking === 0 ? 'B' : 'A'
  const old = body
    .map((row) => row.split(','))
    .filter((row) => row[0] === 'morning' && row[2] === 'script' && row[column('id')] === arm)
  const prior = new Map(old.map((row) => [Number(row[index]), row]))
  assert.equal(old.length, seeds.length)
  assert.equal(prior.size, seeds.length)
  const same = fields
    .map((key, i) => (['plan', 'id', 'changed', 'gap_delta', 'event_delta'].includes(key) ? -1 : i))
    .filter((i) => i >= 0)
  const base = lines.map((row) => row.split(',')).filter((row) => row[column('id')] === 'A')
  assert.equal(base.length, seeds.length)
  for (const row of base) {
    const earlier = prior.get(Number(row[index]))!
    assert.ok(earlier)
    for (const i of same) assert.equal(row[i], earlier[i], dir + ' #' + row[index] + ' ' + fields[i])
  }
  const trials = seeds.map((seed) => {
    const start = createSociety({ ...input, seed })
    const first = progress(launch(start, 0, 'signals'), 1)
    const observed = first.lanes[0].world.timeline[1].people
    for (const [i, lane] of first.lanes.entries()) {
      assert.deepEqual(lane.world.messages[0], start.messages[0])
      const one = lane.world.timeline[1].people
      for (const [j, p] of one.entries()) {
        assert.equal(p.belief, observed[j].belief)
        assert.equal(p.known, observed[j].known)
        assert.equal(p.expectation, i <= 1 ? observed[j].expectation : 0.5)
      }
    }
    const end = progress(first)
    const counted = trial(end)
    for (const [i, { world }] of end.lanes.entries()) {
      const all = world.timeline
        .slice(1)
        .map((frame) => frame.people.every((p) => p.known && p.act && p.belief < 0.5))
      assert.equal(counted.lanes[i].ever, Number(all.some(Boolean)))
      assert.equal(counted.lanes[i].finalAll, Number(all.at(-1)))
      if (i === 3) assert.ok(world.timeline.every((f) => f.people.every((p) => p.expectation === 0.5)))
    }
    return counted
  })
  assert.equal(pairedCSV(trials), csv)
  assert.deepEqual(summarize(trials), sample)
  assert.equal(summaryText(data), await read('report.md'))
  const replay = resumeComparison(await read('morning-signals/comparison.json'))
  assert.deepEqual(trial(replay), trials[42])
  assert.equal(await read('morning-signals/comparison.md'), markdown(report(replay)))
  if (!local && !checking) {
    const [a, b, c, d] = sample.lanes
    const reverse = trials.filter((t) => !t.lanes[0].finalAll && t.lanes[1].finalAll)
    const forward = trials.filter((t) => t.lanes[0].finalAll && !t.lanes[1].finalAll)
    observations.push(
      `**全体首发且关闭查证时**，第 12 步全员私下不信却缺席的世界数，发言与行动都看为 ${a.finalAll}，只看发言为 ${b.finalAll}，只看行动为 ${c.finalAll}，两者都不看为 ${d.finalAll}。同一种子对比前两项，只有 A 达到全员的有 ${forward.length} 组，只有 B 达到的有 ${reverse.length} 组。`,
      '',
    )
    const example = reverse[0]
    if (example) {
      const comparison = playTrial(example)
      await writeFile(join(root, 'reverse.json'), saveComparison(comparison))
      await writeFile(join(root, 'reverse.md'), markdown(report(comparison)))
      observations.push(
        `按种子排序，首个只有 B 达到全员的例子是 ${example.seed}。A 有 ${example.lanes[0].doubtingAction} 人不信却缺席，B 有 ${example.lanes[1].doubtingAction} 人。这是查看结果后选取的反向案例。可打开[差异报告](./reverse.md)，或在实验存档中导入[回放](./reverse.json)。`,
        '',
      )
    }
  }
  const label = (local ? '局部' : '全体') + '首发，查证倾向 ' + pct(checking)
  const total = (values: number[]) => values.reduce((s, v) => s + v, 0)
  for (const [j, l] of sample.lanes.entries()) {
    const matched = trials.map((t) => t.lanes[j].finalAll - t.lanes[0].finalAll)
    const lower = matched.filter((x) => x < 0).length
    const higher = matched.filter((x) => x > 0).length
    assert.equal(total(matched), l.finalAll - sample.lanes[0].finalAll)
    rows.push(
      `| ${local ? '局部' : '全体'} | ${pct(checking)} | ${l.id} ${l.id === 'A' ? '发言与行动' : l.title} | ${l.ever} | ${l.finalAll} | ${j ? lower + ' / ' + higher : '—'} | ${pct(l.gap.mean)} | ${l.acting.mean.toFixed(2)} | ${pct(l.belief.mean)} | ${pct(l.expectation.mean)} |`,
    )
  }
  files.push(
    `- ${label} · [报告](./${dir}/report.md) · [逐种子数据](./${dir}/pairs.csv) · [种子 42 回放](./${dir}/morning-signals/comparison.json)`,
  )
  console.log(
    dir,
    '首步逐人信念与预期、末步配对和基准记录核验通过',
    sample.lanes.map((l) => l.finalAll),
  )
}
for (const local of [false, true]) for (const checking of [0.055, 0]) await cell(local, checking)

await writeFile(
  join(root, 'report.md'),
  [
    '# 估计他人的信念时，发言和行动各有多大影响？',
    '',
    ...observations,
    '用早八剧本原有的种子 0–99 做探索性对照。每个世界 30 人、12 步，首条消息、人口、关系和私人判断算法在同种子同组内保持一致。开局不指定任何人的行动。只改变居民在估计他人信念时使用的线索。',
    '',
    'A 同时参考发言与可见行动，同一人的行动优先。B 只参考发言，C 只参考上一步的可见行动，D 不用这两种线索。D 从第 0 步起维持 50% 的中性预期，仍有社会压力权重。四个世界仍然会收信、传话和更新关系。',
    '',
    '| 首发 | 自主查证 | 估计他人信念的线索 | 曾全员 | 末步全员 | 末步仅 A / 仅本分支 | 不信却缺席人次 | 末步缺席人数 | 末步私人相信程度 | 末步群体预期 |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows,
    '',
    '全员要求 30 人都处理过消息，都认为停课概率低于 50%，又都选择缺席。曾全员和末步全员按世界计数，人次分母是每组 30 人 × 12 步。最后三列为末步的均值，包含尚未接收消息、初值为 50% 的居民。',
    '',
    '逐人复核了第 1 步的知晓与私人判断。四条分支完全一致，之后的行动、关系、消息和私人判断都可能分化。每组 A 还按种子逐项匹配原来查证对照的相应分支。每个种子跨条件重复使用，1,600 次运行只有 100 个不同种子。',
    '',
    '模型把肯定发言解释成偏高的同伴信念，发言人不计自己的发言。系统依据结构化立场计算，不解析“群里好像都不去了”的字面含义。移除发言线索只影响群体预期的更新，私人证据依旧保留。此实验依赖这些假设，不能推断真实社会行为。',
    '',
    '## 数据与回放',
    '',
    ...files,
    '',
    '运行 `npm run society:signals` 生成并复核四组结果。已有全部文件时，可用 `npm run society:signals -- --existing` 单独重算核对。',
    '',
  ].join('\n'),
)
