import { strict as assert } from 'node:assert'
import { parseArgs } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { advance, createSociety } from '../src/society/engine.ts'
import { sceneIds, scenarios } from '../src/society/scenarios.ts'
import {
  launch,
  plans as comparisons,
  progress,
  report,
  markdown,
  saveComparison,
  resumeComparison,
  table,
  type Plan,
} from '../src/society/parallel.ts'
import { trial, summarize, type Trial } from '../src/society/study.ts'
import { inRange } from '../src/core/world.ts'
import type { Scene, Settings } from '../src/society/types.ts'
import { pairedCSV, summaryText, type Study } from '../src/society/study-report.ts'

const string = { type: 'string' } as const
const { values: v } = parseArgs({
  options: {
    scenario: string,
    config: string,
    seed: string,
    seeds: string,
    start: string,
    fork: string,
    plan: string,
    out: string,
  },
})
const settings: Settings = v.config ? JSON.parse(await readFile(v.config, 'utf8')) : {}
const scenario = v.scenario ?? settings.scenario ?? 'all'
const plan = v.plan ?? 'auto'
if (scenario !== 'all' && !sceneIds.includes(scenario as Scene))
  throw new Error('剧本可选 all 或 ' + sceneIds.join('、'))
const available = Object.keys(comparisons) as Plan[]
if (!['auto', ...available, 'both', 'all'].includes(plan))
  throw new Error('方案可选 auto、' + available.join('、') + '、both、all')
if (v.seed !== undefined && (v.seeds !== undefined || v.start !== undefined))
  throw new Error('单次使用 --seed，批量使用 --seeds 和 --start')
const start = inRange(Number(v.seed ?? v.start ?? settings.seed ?? 0), 0, 4294967295)
const count = inRange(
  Number(v.seeds ?? (v.seed !== undefined || settings.seed !== undefined ? 1 : 100)),
  1,
  1000,
)
inRange(start + count - 1, 0, 4294967295)
const seeds = Array.from({ length: count }, (_, i) => start + i)
const root = resolve(v.out ?? (Object.keys(v).length ? 'results/society-custom' : 'results/society'))
const study: Study = { seeds, samples: [] }
const collected: Trial[] = []
const scenes = scenario === 'all' ? sceneIds.filter((id) => id !== 'custom') : [scenario as Scene]
for (const id of scenes) {
  const plans: Plan[] =
    plan === 'all'
      ? available
      : plan === 'auto' && id === 'morning'
        ? ['institutions', 'behavior', 'script']
        : plan === 'auto'
          ? ['institutions', 'script']
          : plan === 'both'
            ? ['institutions', 'behavior']
            : [plan as Plan]
  for (const p of plans) {
    const folder = join(root, id + '-' + p)
    await mkdir(folder, { recursive: true })
    const trials: Trial[] = []
    for (const seed of seeds) {
      const base = advance(createSociety({ ...settings, scenario: id, seed }), Number(v.fork ?? 0))
      const worlds = progress(launch(base, base.tick, p))
      const data = trial(worlds)
      trials.push(data)
      if (seed === (seeds.includes(42) ? 42 : seeds[0])) {
        const r = report(worlds)
        const replay = saveComparison(worlds)
        assert.deepEqual(report(resumeComparison(replay)), r)
        await Promise.all([
          writeFile(join(folder, 'comparison.json'), replay),
          writeFile(join(folder, 'comparison.md'), markdown(r)),
          writeFile(join(folder, 'metrics.csv'), table(r)),
        ])
      }
    }
    const s = summarize(trials)
    study.samples.push(s)
    collected.push(...trials)
    console.log(
      scenarios[id].title,
      p,
      s.n,
      '组',
      s.metric,
      s.lanes.map((l) => l.id + ' ' + l.event.mean).join(' / '),
    )
  }
}
await Promise.all([
  writeFile(join(root, 'summary.json'), JSON.stringify(study, null, 2) + '\n'),
  writeFile(join(root, 'pairs.csv'), pairedCSV(collected)),
  writeFile(join(root, 'report.md'), summaryText(study)),
])
console.log(
  `已完成 ${collected.length} 组配对，共 ${collected.length * 4} 个世界。报告位于 ${root}/report.md`,
)
