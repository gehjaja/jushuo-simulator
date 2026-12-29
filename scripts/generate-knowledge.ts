import { mkdir, writeFile } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { createGzip } from 'node:zlib'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { strict as assert } from 'node:assert'
import { restore, serialize } from '../src/core/snapshot.ts'
import { arms } from '../src/core/batch.ts'
import { cellKey, designCells, type Cell, type Design } from '../src/coverage.ts'
import { buildComparison } from '../src/core/report.ts'
import {
  runSample,
  emptyGroup,
  summarizeGroup,
  summary,
  primaryCell,
  type Example,
  type Sample,
  rowHeader,
  csvRow,
} from '../src/coverage-run.ts'
import type { Series } from '../src/coverage-stats.ts'
import { proofBuilder } from './knowledge-proof.ts'
import { saveJSON } from './runner.ts'

type Groups = Record<string, { start: number; count: number }>

export async function exportCase(dir: string, design: Design, cell: Cell, seed: number) {
  const sample = runSample(design, cell, seed)
  const { baseline, relaxed } = sample.pair
  await mkdir(dir, { recursive: true })
  const options = { phrase: design.claim, exactImpact: true }
  await saveJSON(join(dir, 'scenario.json'), {
    ...design.spec,
    config: baseline.config,
    impactTarget: design.claim,
  })
  await saveJSON(join(dir, 'comparison.json'), buildComparison(baseline, relaxed, options))
  for (const key of arms) {
    const world = sample.pair[key]
    const { counter } = sample[key]
    assert.deepEqual(restore(serialize(world)), world)
    await writeFile(join(dir, key + '.snapshot.json'), serialize(world))
    if (counter) {
      assert.deepEqual(restore(serialize(counter)), counter)
      await writeFile(join(dir, key + '.without.snapshot.json'), serialize(counter))
      await saveJSON(join(dir, key + '.without.comparison.json'), buildComparison(world, counter, options))
    }
  }
  return sample.row
}
async function writeSample(dir: string, sample: Sample, example: Example) {
  await mkdir(dir, { recursive: true })
  const worlds = { ...sample.pair, without: sample[example.arm].counter! }
  for (const [name, world] of Object.entries(worlds)) {
    const json = serialize(world)
    assert.deepEqual(restore(json), world)
    await writeFile(join(dir, name + '.snapshot.json'), json)
  }
}

export async function generateKnowledge(dir: string, design: Design, groups: Groups) {
  await mkdir(dir, { recursive: true })
  await saveJSON(join(dir, 'scenario.json'), design.spec)
  const examples: Record<string, Example | null> = {}
  const series: Record<string, Series> = {}
  const csv = [rowHeader]
  async function* generate() {
    for (const [group, { start, count }] of Object.entries(groups)) {
      examples[group] = null
      const rows = emptyGroup()
      for (let seed = start; seed < start + count; seed++) {
        const { proof, add } = proofBuilder(group, seed, design)
        for (const cell of designCells) {
          const sample = runSample(design, cell, seed)
          add(cell, sample)
          rows[cellKey(cell)].push(sample.row)
          csv.push(csvRow(group, cell, sample.row))
          const arm = arms.find((key) => sample[key].counts.first !== null)
          if (arm && !examples[group]) {
            const example = { seed, cell, arm }
            examples[group] = example
            await writeSample(join(dir, 'examples', group), sample, example)
          }
        }
        yield JSON.stringify(proof) + '\n'
        if ((seed - start + 1) % 100 === 0 || seed === start + count - 1)
          console.log(group, seed - start + 1, '/', count)
      }
      series[group] = summarizeGroup(rows)
    }
  }
  await pipeline(
    Readable.from(generate()),
    createGzip({ level: 6 }),
    createWriteStream(join(dir, 'proof.ndjson.gz')),
  )
  const result = summary(design, series, examples)
  if (series.holdout) {
    const first = series.holdout.cells[cellKey(primaryCell)]
    const seed = Math.min(...first.baseline.seeds, ...first.relaxed.seeds)
    if (Number.isFinite(seed)) await exportCase(join(dir, 'examples', 'primary'), design, primaryCell, seed)
  }
  await saveJSON(join(dir, 'summary.json'), result)
  await writeFile(join(dir, 'pairs.csv'), csv.join('\n') + '\n')
  return result
}
