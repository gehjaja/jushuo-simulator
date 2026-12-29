import { arms } from './core/batch.ts'
import { cellKey, designCells, type Design } from './coverage.ts'
import {
  csvRow,
  emptyGroup,
  rowHeader,
  runSample,
  summarizeGroup,
  summary,
  type KnowledgeSummary,
  type Example,
} from './coverage-run.ts'

export type CustomStudy = { design: Design; report: KnowledgeSummary; csv: string }
export type StudyJob = { design: Design; start: number; count: number }
export type StudyUpdate =
  | { kind: 'progress'; completed: number }
  | { kind: 'finished'; result: CustomStudy }
  | { kind: 'error'; message: string }

// One runner for the embedded worker and for browsers without worker support.
// Elapsed time only controls progress updates. Never expose incomplete rows.
export function createStudy({ design, start, count }: StudyJob) {
  const rows = emptyGroup()
  const csv = [rowHeader]
  let example: Example | null = null
  let index = 0
  return function advance(budget: number): StudyUpdate {
    const before = performance.now()
    try {
      do {
        const cell = designCells[index % designCells.length]
        const seed = start + Math.floor(index / designCells.length)
        const { row } = runSample(design, cell, seed)
        rows[cellKey(cell)].push(row)
        const arm = arms.find((key) => row[key].first !== null)
        if (!example && arm) example = { seed, cell, arm }
        csv.push(csvRow('custom', cell, row))
        index++
      } while (index < count * designCells.length && performance.now() - before < budget)
      if (index < count * designCells.length) return { kind: 'progress', completed: index }
      return {
        kind: 'finished',
        result: {
          design,
          report: summary(design, { custom: summarizeGroup(rows) }, { custom: example }),
          csv: csv.join('\n') + '\n',
        },
      }
    } catch (e) {
      return { kind: 'error', message: e instanceof Error ? e.message : '无法运行实验' }
    }
  }
}
