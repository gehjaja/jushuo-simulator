import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createSociety } from '../src/society/engine.ts'
import {
  launch,
  progress,
  report,
  saveComparison,
  markdown,
  resumeComparison,
} from '../src/society/parallel.ts'
import { checkRun, type RunSummary } from '../src/society/reach.ts'
import type { Study } from '../src/society/study-report.ts'

const root = 'results/society-confirm'
const {
  values: { existing },
} = parseArgs({ options: { existing: { type: 'boolean' } } })
await mkdir(root, { recursive: true })
const local = ['--config', 'experiments/society-local.json']
const execute = (path: string, ...args: string[]) =>
  execFileSync(process.execPath, ['scripts/' + path + '.ts', ...args], { stdio: 'inherit' })

if (!existing) {
  // A clean checkout has no generated data. Retain the full 17 exploratory designs.
  if (!existsSync('results/society/summary.json')) execute('society')
  if (!existsSync('results/society-local/summary.json'))
    execute('society', ...local, '--out', 'results/society-local')
  for (const scope of ['full', 'local']) {
    const out = join(root, scope)
    execute(
      'society',
      ...(scope === 'local' ? local : ['--scenario', 'morning']),
      '--plan',
      'script',
      '--start',
      '1100',
      '--seeds',
      '1000',
      '--out',
      out,
    )
    execute('audit-society', '--out', out)
  }
}
async function read(heldOut: boolean, limited: boolean) {
  const folder = heldOut
    ? join(root, limited ? 'local' : 'full')
    : limited
      ? 'results/society-local'
      : 'results/society'
  const data: Study = JSON.parse(await readFile(join(folder, 'summary.json'), 'utf8'))
  const seeds = Array.from({ length: heldOut ? 1000 : 100 }, (_, i) => (heldOut ? 1100 + i : i))
  assert.deepEqual(data.seeds, seeds)
  const sample = data.samples.filter((s) => s.design.scenario === 'morning' && s.plan === 'script')
  assert.equal(sample.length, 1)
  return checkRun(
    await readFile(join(folder, 'pairs.csv'), 'utf8'),
    seeds,
    sample[0],
    limited ? 'neighbors' : 'all',
    heldOut && limited,
  )
}
const main = { full: await read(true, false), local: await read(true, true) }
const exploratory = { full: await read(false, false), local: await read(false, true) }
const percent = (v: number) => (100 * v).toFixed(2) + '%'
const { pair, lanes } = main.local
const difference = (pair.difference * 100).toFixed(2)
const lines = [
  '# 早八实验 · 从一条局部传言到全员缺席',
  '',
  `1,000 个新种子中，只把消息发给首位发言人及其联系人，A 的自主查证倾向是 5.5%，第 12 步有 **${lanes[0].terminal}** 个世界全员不信却缺席。B 仅关闭自主查证，有 **${lanes[1].terminal}** 个世界出现同一结果。差值为 ${difference} 个百分点。`,
  '',
  `把首条消息直接发给所有人，B 的次数变为 ${main.full.lanes[1].terminal}。开局的知晓范围会影响这个现象出现的频率。`,
  '',
  '> 这些是规则模型的模拟结果。首发内容本身含有“群里好像都不去了”，群体预期来自口头表态和可见行动。即使出现了集体行为，也不能推断真实人群会作出相同选择。',
  '',
  '## 固定的主要比较',
  '',
  '依据[复核方案](../../experiments/society-protocol.md)，只对新种子的局部首发 A、B 比较末步结果。要求 30 人都处理过消息，个人相信程度都低于 50%，又都采取了缺席行动。每个种子只计一次。先前看到的 100 个种子另列。',
  '',
  `两边都发生 ${pair.both} 组，仅 A 发生 ${pair.onlyA} 组，仅 B 发生 ${pair.onlyB} 组，两边都没有 ${pair.neither} 组。${pair.p === null ? '没有不一致配对。' : '配对双侧精确 McNemar 检验 p = ' + pair.p.toPrecision(5) + '。'}`,
  '',
  `末步出现比例的 95% Wilson 区间分别为 A ${lanes[0].interval.map(percent).join(' 至 ')}、B ${lanes[1].interval.map(percent).join(' 至 ')}。区间描述各分支在该模拟设定下的抽样波动，不涵盖参数和机制选择带来的不确定性。`,
]
function cohort(title: string, data: { full: RunSummary; local: RunSummary }, folder: string) {
  lines.push(
    '',
    '## ' + title,
    '',
    '| 首发 | 分支 | 首步知晓人数 | 末步知晓人数 | 末步全员知晓 | 曾全员不信却缺席 | 末步仍全员如此 | 占全部人次 | 占已知晓人次 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  )
  for (const series of [data.local, data.full])
    for (const l of series.lanes)
      lines.push(
        `| ${series.audience === 'neighbors' ? '局部' : '全体'} | ${l.id} ${l.title} | ${l.averageFirst.toFixed(2)} | ${l.averageKnow.toFixed(2)} | ${l.aware} | ${l.ever} | ${l.terminal} | ${percent(l.allGap)} | ${percent(l.knownGap)} |`,
      )
  lines.push(
    '',
    '人数是各世界平均值，三列全员结果为组数。最后两列都以不信却选择缺席的人次为分子，分母分别取 30 人 × 12 步与逐步已知晓人数之和，先在每个种子内计算，再取平均。',
    '',
    '局部 B 末步全员不信却缺席的种子为' + (data.local.localHits.join('、') || '空集') + '。',
  )
  const seed = data.local.localHits[0]
  if (seed !== undefined)
    lines.push(
      '',
      `打开[种子 ${seed} 的差异报告](./${folder}.md)，或在社会实验室「实验存档」导入[四世界回放](./${folder}.json)。`,
    )
}
cohort('新种子 1100–2099，1,000 组', main, 'example')
cohort('探索种子 0–99，100 组', exploratory, 'pilot')
lines.push(
  '',
  '知晓人数会受查证、证据转述与关系变化影响。每个种子的首发对象在分支间固定，后续到达的人群可能不同。只看最终知晓的世界会引入筛选，无法据此估计查证的因果作用。',
)

async function verifyExamples(run: RunSummary, name: string) {
  for (const seed of run.localHits) {
    const source = createSociety({ audience: 'neighbors', seed })
    const batch = progress(launch(source, 0, 'script'))
    const [a, b] = batch.lanes.map((l) => l.world)
    assert.deepEqual(a.commands, [])
    assert.deepEqual(b.commands, [{ tick: 0, op: { type: 'rules', patch: { checking: 0 } } }])
    assert.deepEqual(a.messages[0].to, b.messages[0].to)
    for (const person of b.people) {
      const m = person.minds[0]
      assert.ok(m.act && m.belief < 0.5 && m.heard > 0)
      assert.ok(b.messages.some((t) => t.tick < b.tick && t.to.includes(person.id)))
    }
    if (seed !== run.localHits[0]) continue
    const json = saveComparison(batch)
    const summary = report(batch)
    assert.deepEqual(report(resumeComparison(json)), summary)
    await writeFile(join(root, name + '.json'), json)
    await writeFile(join(root, name + '.md'), markdown(summary))
    if (name !== 'example') continue
    lines.push(
      '',
      `## 新种子中按编号排序的第一例 · ${seed}`,
      '',
      `第 0 步只有 ${a.messages[0].to.length} 人收到首条消息。系统在下一步才处理收信。B 中没有指定任何人的行动，全部人都实际收到过消息。`,
      '',
      '| 步 | A 知晓 | A 相信 | A 缺席 | A 不信却缺席 | B 知晓 | B 相信 | B 缺席 | B 不信却缺席 |',
      '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    )
    a.timeline.forEach((frame, i) => {
      const fields = [frame, b.timeline[i]].flatMap((f) => [f.know, f.affirm, f.acting, f.doubtingAction])
      lines.push('| ' + frame.tick + ' | ' + fields.join(' | ') + ' |')
    })
  }
}
await verifyExamples(main.local, 'example')
await verifyExamples(exploratory.local, 'pilot')
lines.push(
  '',
  '## 复现',
  '',
  '在项目根目录执行 `npm run society:confirm`。程序将从同一设计重建两组各 1,000 个种子的四分支实验，重跑复核计数和传播链，再按种子编号配对。输出文件包括[统计 JSON](./summary.json)、新种子的[局部首发](./local/pairs.csv)和[全体首发](./full/pairs.csv)明细、探索组的[局部首发](../society-local/pairs.csv)和[全体首发](../society/pairs.csv)明细。',
  '',
)
await writeFile(join(root, 'summary.json'), JSON.stringify({ main, exploratory }, null, 2) + '\n')
await writeFile(join(root, 'report.md'), lines.join('\n'))
console.log(
  `新种子复核完成，局部首发 A ${lanes[0].terminal}/1000，B ${lanes[1].terminal}/1000。${root}/report.md`,
)
