import { inRange } from './core/world.ts'
import { cellKey, type Cell, type Counts, type CoverageRow } from './coverage.ts'
import type { Arm } from './core/batch.ts'

// Exact two-sided paired test, conditioning on discordant pairs. Start with
// relative mass 1 at the mode to avoid overflow for large binomial coefficients.
export function mcnemar(onlyA: number, onlyB: number) {
  const n = inRange(onlyA, 0, 1e6) + inRange(onlyB, 0, 1e6)
  if (n === 0) return null
  const tail = Math.min(onlyA, onlyB)
  const mode = Math.floor(n / 2)
  if (tail === mode) return 1
  let total = 1,
    sum = 0,
    weight = 1
  for (let k = mode; k > 0; k--) {
    weight *= k / (n - k + 1)
    total += weight
    if (k - 1 <= tail) sum += weight
  }
  weight = 1
  for (let k = mode; k < n; k++) {
    weight *= (n - k) / (k + 1)
    total += weight
  }
  return Math.min(1, (2 * sum) / total)
}
export function wilson(hits: number, count: number): number[] {
  inRange(count, 1, Number.MAX_SAFE_INTEGER)
  const p = inRange(hits, 0, count) / count
  const z = 1.959963984540054
  const half = z * Math.sqrt(count * p * (1 - p) + (z * z) / 4)
  const center = hits + (z * z) / 2,
    scale = count + z * z
  return [hits === 0 ? 0 : (center - half) / scale, hits === count ? 1 : (center + half) / scale]
}
const stages = [
  'received',
  'relayed',
  'retained',
  'unawareReceived',
  'unawareRelayed',
  'unawareRetained',
] as const
type Stage = (typeof stages)[number]
function totals(f: (key: Stage) => number) {
  return Object.fromEntries(stages.map((k) => [k, f(k)])) as Record<Stage, number>
}

function armTotals(rows: CoverageRow[], arm: Arm) {
  const count = (f: (c: Counts) => boolean) => rows.filter((row) => f(row[arm])).length
  const seeds = rows
    .filter((row) => row[arm].first !== null)
    .map((r) => r.seed)
    .sort((a, b) => a - b)
  const replacements = new Map<string | null, number>()
  for (const row of rows) {
    const { first, instead } = row[arm]
    if (first !== null) replacements.set(instead, (replacements.get(instead) ?? 0) + 1)
  }
  return {
    seeds,
    hits: seeds.length,
    interval: wilson(seeds.length, rows.length),
    expanded: count((c) => c.expanded),
    considered: count((c) => c.considered),
    inferred: count((c) => c.inferred),
    gone: count((c) => c.first !== null && c.alternate === null),
    instead: [...replacements].map(([impact, worlds]) => ({ impact, worlds })),
    ...totals((k) => count((c) => c[k] > 0)),
    people: totals((k) => rows.reduce((sum, row) => sum + row[arm][k], 0)),
  }
}

export function summarizeCell(rows: CoverageRow[]) {
  const n = rows.length
  if (!n || new Set(rows.map((r) => r.seed)).size !== n) throw new Error('请提供互不重复的种子')
  const baseline = armTotals(rows, 'baseline'),
    relaxed = armTotals(rows, 'relaxed')
  const both = rows.filter((r) => r.baseline.first !== null && r.relaxed.first !== null).length
  const onlyA = baseline.hits - both,
    onlyB = relaxed.hits - both
  type Frequency = { worlds: number; firstSeed: number | null }
  const alternatives = new Map<string, Record<Arm, Frequency>>()
  for (const row of rows)
    for (const arm of ['baseline', 'relaxed'] as const) {
      for (const impact of row[arm].inferences) {
        if (!alternatives.has(impact))
          alternatives.set(impact, {
            baseline: { worlds: 0, firstSeed: null },
            relaxed: { worlds: 0, firstSeed: null },
          })
        const entry = alternatives.get(impact)![arm]
        entry.worlds++
        entry.firstSeed = Math.min(entry.firstSeed ?? row.seed, row.seed)
      }
    }
  const outcomes = [...alternatives]
    .map(([impact, stats]) => ({ impact, ...stats }))
    .sort((a, b) => b.relaxed.worlds - a.relaxed.worlds || b.baseline.worlds - a.baseline.worlds)
  return {
    n,
    baseline,
    relaxed,
    paired: { neither: n - both - onlyA - onlyB, both, onlyA, onlyB, delta: (onlyB - onlyA) / n },
    outcomes,
  }
}
export type CellSummary = ReturnType<typeof summarizeCell>
export type Series = { start: number; count: number; cells: Record<string, CellSummary> }
export function atCell(series: Series, cell: Cell) {
  return series.cells[cellKey(cell)]
}
