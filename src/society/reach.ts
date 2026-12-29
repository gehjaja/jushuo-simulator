import { mcnemar, wilson } from '../coverage-stats.ts'
import { equalJSON } from '../core/snapshot.ts'
import { setup } from './scenarios.ts'
import { precise, type Summary } from './study.ts'

export function endpoints(pairs: [number, number][], primary: boolean) {
  if (!pairs.length || pairs.some((pair) => pair.some((n) => n !== 0 && n !== 1)))
    throw new Error('需要逐种子配对的二值结果')
  const both = pairs.filter(([a, b]) => a && b).length
  const onlyA = pairs.filter(([a, b]) => a && !b).length
  const onlyB = pairs.filter(([a, b]) => !a && b).length
  return {
    both,
    onlyA,
    onlyB,
    neither: pairs.length - both - onlyA - onlyB,
    difference: precise((onlyB - onlyA) / pairs.length),
    p: primary ? mcnemar(onlyA, onlyB) : null,
  }
}

// Read the simulator's own numeric / enumerated columns only. They contain
// no free-text fields. Never pair different seeds by their row positions.
export function checkRun(
  csv: string,
  seeds: number[],
  sample: Summary,
  audience: 'neighbors' | 'all',
  primary: boolean,
) {
  const { seed: _, ...design } = setup({ scenario: 'morning', audience })
  if (
    sample.n !== seeds.length ||
    sample.fork !== 0 ||
    sample.plan !== 'script' ||
    !equalJSON(design, sample.design) ||
    new Set(seeds).size !== seeds.length ||
    sample.lanes.map((l) => l.id).join('') !== 'ABCD' ||
    (primary && audience !== 'neighbors')
  )
    throw new Error('首发实验的设计或种子有误')
  const [header, ...rows] = csv
    .trim()
    .split(/\r?\n/)
    .map((l) => l.split(','))
  const records = new Map<string, Record<string, string>>()
  for (const fields of rows) {
    const r = Object.fromEntries(header.map((k, i) => [k, fields[i]]))
    if (r.scenario !== 'morning' || r.plan !== 'script') continue
    const key = r.seed + '-' + r.id
    if (
      fields.length !== header.length ||
      records.has(key) ||
      r.opening !== (audience === 'all' ? 'default' : audience) ||
      +r.fork !== 0 ||
      +r.population !== design.population ||
      +r.duration !== design.duration ||
      !['0', '1'].includes(r.finalAll) ||
      +r.finalAll !== Number(+r.doubtingAction === design.population) ||
      +r.know < +r.doubtingAction ||
      +r.know > design.population
    )
      throw new Error('种子记录重复或内容有误')
    records.set(key, r)
  }
  if (records.size !== seeds.length * 4) throw new Error('分支记录数不完整')
  const joined = seeds.map((seed) =>
    sample.lanes.map(({ id }) => {
      const row = records.get(seed + '-' + id)
      if (!row) throw new Error('缺少对应种子的分支')
      return row
    }),
  )
  const n = seeds.length
  const lanes = sample.lanes.map((l, i) => {
    const col = joined.map((r) => r[i])
    const sum = (k: string) => col.reduce((s, r) => s + Number(r[k]), 0)
    const terminal = sum('finalAll')
    const aware = col.filter((r) => Number(r.know) === design.population).length
    if (
      terminal !== l.finalAll ||
      sum('ever') !== l.ever ||
      aware !== l.allInformed ||
      precise(sum('gap') / n) !== l.gap.mean ||
      precise(sum('gapKnown') / n) !== l.gapKnown.mean ||
      precise(sum('know') / n) !== l.know.mean
    )
      throw new Error('逐种子统计与汇总不一致')
    return {
      id: l.id,
      title: l.title,
      averageFirst: precise(sum('firstRead') / n),
      averageKnow: l.know.mean,
      aware,
      ever: l.ever,
      terminal,
      interval: wilson(terminal, n),
      allGap: l.gap.mean,
      knownGap: l.gapKnown.mean,
    }
  })
  return {
    n,
    audience,
    lanes,
    pair: endpoints(
      joined.map(([a, b]) => [+a.finalAll, +b.finalAll]),
      primary,
    ),
    localHits: audience === 'neighbors' ? seeds.filter((_, i) => +joined[i][1].finalAll) : [],
  }
}
export type RunSummary = ReturnType<typeof checkRun>
