import type { Arm } from './core/batch.ts'
import { levels, type Cell } from './coverage.ts'
import { blocks } from './coverage-run.ts'

export type KnowledgeLink = Cell & { group: keyof typeof blocks; seed?: number; arm?: Arm }

export function knowledgeLink(search: string): KnowledgeLink | undefined {
  const p = new URLSearchParams(search),
    group = p.get('knowledge')
  if (group !== 'repeat' && group !== 'holdout') return
  const { start, count } = blocks[group]
  const raw = p.get('seed') ?? ''
  const seed = /^\d{1,4}$/.test(raw) && +raw >= start && +raw < start + count ? +raw : undefined
  const mode = p.get('mode') === 'bundle' ? 'bundle' : 'independent'
  const percent = levels.find((level) => String(level) === p.get('coverage')) ?? 50
  const arm = p.get('arm') === 'A' ? 'baseline' : p.get('arm') === 'B' ? 'relaxed' : undefined
  return { group, mode, percent, seed, arm }
}

export function setKnowledgeLink(value?: KnowledgeLink) {
  if (!/^https?:$/.test(location.protocol)) return
  const url = new URL(location.href)
  if (value) {
    url.searchParams.set('knowledge', value.group)
    url.searchParams.set('mode', value.mode)
    url.searchParams.set('coverage', String(value.percent))
    if (value.seed !== undefined) url.searchParams.set('seed', String(value.seed))
    if (value.arm) url.searchParams.set('arm', value.arm === 'baseline' ? 'A' : 'B')
  } else if (url.searchParams.has('knowledge')) {
    for (const key of ['knowledge', 'mode', 'coverage', 'arm', 'seed']) url.searchParams.delete(key)
  }
  if (url.href !== location.href) window.history.replaceState(window.history.state, '', url)
}
