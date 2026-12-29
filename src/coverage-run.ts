import { arms, type Arm } from './core/batch.ts'
import {
  cellKey,
  designCells,
  inspect,
  runCell,
  type Cell,
  type Counts,
  type CoverageRow,
  type Design,
} from './coverage.ts'
import { atCell, mcnemar, summarizeCell, type Series } from './coverage-stats.ts'

export const primaryCell: Cell = { mode: 'independent', percent: 50 }
export const blocks = { repeat: { start: 0, count: 100 }, holdout: { start: 100, count: 1000 } }

export function runSample(design: Design, cell: Cell, seed: number) {
  const pair = runCell(design, cell, seed)
  const baseline = inspect(pair.baseline, design),
    relaxed = inspect(pair.relaxed, design)
  const row: CoverageRow = { seed, baseline: baseline.counts, relaxed: relaxed.counts }
  return { row, pair, baseline, relaxed }
}
export type Sample = ReturnType<typeof runSample>
export type Example = { seed: number; cell: Cell; arm: Arm }

export type GroupRows = Record<string, CoverageRow[]>
export function emptyGroup(): GroupRows {
  return Object.fromEntries(designCells.map((cell) => [cellKey(cell), []]))
}

export function summarizeGroup(rows: GroupRows): Series {
  const cells = Object.fromEntries(
    designCells.map((cell) => {
      const key = cellKey(cell)
      return [key, summarizeCell(rows[key])]
    }),
  )
  const seeds = rows[cellKey(designCells[0])].map((r) => r.seed)
  if (
    Object.values(rows).some(
      (list) => list.length !== seeds.length || list.some((r, i) => r.seed !== seeds[0] + i),
    )
  )
    throw new Error('各条件必须使用同一组连续种子')
  return { start: seeds[0], count: seeds.length, cells }
}

export function summary(
  design: Design,
  series: Record<string, Series>,
  examples: Record<string, Example | null>,
) {
  const { focus, response, claim } = design
  const test = series.holdout && atCell(series.holdout, primaryCell)
  const primary = test
    ? { group: 'holdout', ...primaryCell, alpha: 0.05, p: mcnemar(test.paired.onlyA, test.paired.onlyB) }
    : null
  return { format: 'jushuo-knowledge/1', focus, response, claim, series, primary, examples }
}
export type KnowledgeSummary = ReturnType<typeof summary>

const fields: (keyof Counts)[] = [
  'first',
  'tick',
  'actor',
  'expanded',
  'considered',
  'inferred',
  'received',
  'relayed',
  'retained',
  'unawareReceived',
  'unawareRelayed',
  'unawareRetained',
  'alternate',
]
export const rowHeader = [
  'group',
  'seed',
  'mode',
  'percent',
  ...arms.flatMap((arm) => fields.map((key) => arm + '_' + key)),
].join(',')
export function csvRow(group: string, cell: Cell, row: CoverageRow) {
  const mode = cell.percent === 0 || cell.percent === 100 ? 'shared' : cell.mode
  return [
    group,
    row.seed,
    mode,
    cell.percent,
    ...arms.flatMap((arm) =>
      fields.map((k) => {
        const value = row[arm][k]
        return value === null ? '' : Number(value)
      }),
    ),
  ].join(',')
}
