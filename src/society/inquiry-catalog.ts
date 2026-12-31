// Frozen data for the published comparison. This module has no file I/O, so
// the CLI and the browser can check exactly the same rows against the engine.
import { advance, createSociety } from './engine.ts'
import { arms } from './inquiry.ts'
import {
  batchStart,
  inquiryTable,
  measure,
  pairs,
  type BatchPlan,
  type Measurement,
} from './inquiry-study.ts'
import { book } from './snapshot.ts'

export const datasets = [
  'replication',
  'confirmation',
  'fixed',
  'resume',
  'pressure',
  'peers',
  'quiet',
  'natural',
] as const
export type Dataset = (typeof datasets)[number]
export const labels: Record<Dataset, string> = {
  replication: '复核原样本',
  confirmation: '主实验新样本',
  fixed: '继续关闭自主查证',
  resume: '恢复自主查证',
  pressure: '社会压力减半',
  peers: '暂停推测同伴',
  quiet: '停止自主分享',
  natural: '从开局允许自主查证',
}
export function planFor(key: Dataset): BatchPlan {
  const original = key === 'replication'
  const start = advance(
    createSociety({
      scenario: 'morning',
      seed: 1115,
      audience: 'neighbors',
      rules: { checking: key === 'natural' ? 0.055 : 0 },
    }),
    2,
  )
  return {
    base: book(start),
    first: original ? 0 : key === 'confirmation' ? 30000 : 40000,
    total: original ? 100 : 1000,
    actor: 9,
    topic: 0,
    setting: key === 'pressure' || key === 'resume' || key === 'peers' || key === 'quiet' ? key : 'keep',
  }
}

function invalid(): never {
  throw new Error('实验明细与预设条件不一致，可以从头运行复核。')
}
export function readSample(key: Dataset, raw: string) {
  const plan = planFor(key)
  return { plan, rows: readRows(plan, raw) }
}
export function readRows(plan: BatchPlan, raw: string): Measurement[] {
  const text = raw.replaceAll('\r\n', '\n')
  const [header, ...lines] = text.trimEnd().split('\n')
  if (header + '\n' !== inquiryTable([]) || lines.length !== plan.total) invalid()
  const rows = lines.map((line, index): Measurement => {
    const values = line.split(',')
    let offset = 0
    const number = () => {
      const token = values[offset++]
      if (!token || !/^(-?[1-9]\d*|0)$/.test(token) || !Number.isSafeInteger(+token)) invalid()
      return +token
    }
    const seed = number(),
      actor = number(),
      topic = number(),
      fork = number(),
      tick = number(),
      eligible = number()
    if (
      seed !== plan.first + index ||
      actor !== plan.actor ||
      topic !== plan.topic ||
      fork !== plan.base.tick ||
      tick !== plan.base.config.duration ||
      eligible > 1 ||
      eligible < 0
    )
      invalid()
    const counts = {} as Measurement['arms'],
      gaps: Measurement['gaps'] = {}
    for (const key of arms)
      counts[key] = {
        acting: number(),
        known: number(),
        doubt: number(),
        reached: number(),
        held: number(),
        missing: number(),
      }
    for (const [a, b] of pairs) {
      const delta = number(),
        more = number(),
        fewer = number(),
        exposure = number(),
        exposureNet = number()
      let first: number | null = null
      if (values[offset] === '') offset++
      else first = number()
      if (counts[b].acting - counts[a].acting !== delta || delta !== more - fewer + exposureNet) invalid()
      gaps[a + b] = { more, fewer, exposure, exposureNet, first }
    }
    if (offset !== values.length) invalid()
    return { seed, actor, topic, fork, tick, eligible: !!eligible, arms: counts, gaps }
  })
  return rows
}

export function inspectSample(plan: BatchPlan, row: Measurement) {
  if (!row.eligible) throw new Error('这组尚未读到话题，不能回放人为查证。')
  const world = batchStart(plan, row.seed)
  const actual = measure(world, plan.actor, plan.topic)
  if (inquiryTable([actual]) !== inquiryTable([row])) invalid()
  return world
}
