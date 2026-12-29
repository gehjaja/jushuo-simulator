// These are visible experimental inputs shared by the UI and the CLI. The engine
// has no dependency on these scenarios or their observation targets.
import campusAgenda from '../experiments/campus-agenda.json' with { type: 'json' }
import culture from '../experiments/culture.json' with { type: 'json' }
import { campusText, configure, inRange, validateRules } from './core/world.ts'
import { parseEvent, requireText } from './core/slots.ts'
import { differences } from './core/metrics.ts'
import type { Experiment, Pair } from './core/experiment.ts'

export type Scenario = { spec: Experiment; phrase?: string; exactImpact?: boolean }
export type Condition = Scenario & { id: string; title: string }
export const original: Scenario = { spec: { event: campusText } }

export function conditions(): Condition[] {
  const withAgenda = structuredClone(campusAgenda)
  const shifted = structuredClone(withAgenda)
  for (const item of shifted.config.agenda) {
    if (item.time === '今晚八点' && item.venue === '操场') item.time = '明晚八点'
  }
  const disabled: Experiment = {
    ...structuredClone(withAgenda),
    rules: { evolution: { weights: { consequence: 0 } } },
  }
  const { target, ...transfer } = structuredClone(culture)
  return [
    { ...original, id: 'primary', title: '仅原通知' },
    { spec: withAgenda, id: 'agenda', title: '加入公开日程' },
    { spec: shifted, id: 'shifted', title: '日程错时' },
    { spec: disabled, id: 'disabled', title: '禁用后果推断' },
    { spec: transfer, phrase: target, id: 'transfer', title: '文化馆迁移' },
  ]
}

export const exampleAgenda = () => structuredClone(campusAgenda.config.agenda)

export type StudyLink = { id: string; seed?: number }

// Links can select an existing public experiment, never supply a rule or a message.
export function studyLink(search: string): StudyLink | undefined {
  const params = new URLSearchParams(search)
  const id = params.get('study')
  if (!id || !conditions().some((c) => c.id === id)) return
  const seed = params.get('seed')
  return { id, seed: seed && /^\d{1,2}$/.test(seed) ? Number(seed) : undefined }
}

function checkFields(value: unknown, fields: string[], name: string) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(name + '必须是对象')
  for (const k of Object.keys(value)) if (!fields.includes(k)) throw new Error(name + '有未知字段 ' + k)
}

// Shared by Node and the browser. Split the observer off before creating a world.
export function parseScenario(text: string): Scenario {
  const raw: Experiment & { target?: string; impactTarget?: string } = JSON.parse(text)
  checkFields(raw, ['config', 'event', 'rules', 'source', 'mutationB', 'target', 'impactTarget'], '场景')
  if (!raw.event) throw new Error('场景文件需要 event 字段')
  const { target, impactTarget, ...spec } = raw
  if (target !== undefined && impactTarget !== undefined) throw new Error('请只选择一种观察方式')
  const phrase =
    impactTarget !== undefined
      ? requireText(impactTarget, 168).trim()
      : target === undefined
        ? undefined
        : requireText(target, 160).trim()
  if (spec.config !== undefined)
    checkFields(
      spec.config,
      [
        'template',
        'name',
        'seed',
        'agenda',
        'knowledge',
        'population',
        'density',
        'startTime',
        'minutesPerTick',
        'duration',
      ],
      '世界',
    )
  if (typeof spec.event !== 'string')
    checkFields(spec.event, ['event', 'time', 'location', 'impact', 'modifiers', 'text'], '事件')
  const world = configure(spec.config ?? {})
  parseEvent(spec.event)
  if (spec.rules !== undefined) validateRules(spec.rules)
  if (spec.source !== undefined) inRange(spec.source, 0, world.population - 1)
  if (spec.mutationB !== undefined) inRange(spec.mutationB, 0, 1, false)
  return { spec, phrase, ...(impactTarget !== undefined ? { exactImpact: true } : {}) }
}

export function scenarioFile({
  spec,
  phrase,
  exactImpact,
}: Scenario): Experiment & { target?: string; impactTarget?: string } {
  return { ...spec, ...(phrase ? (exactImpact ? { impactTarget: phrase } : { target: phrase }) : {}) }
}

// Only reduce a pair to the CLI scene schema if a single injection and the
// initial rules reproduce it without dropping interventions or recorded outputs.
export function portableScenario(
  { baseline: a, relaxed: b }: Pair,
  phrase?: string,
  exactImpact = false,
): Scenario | null {
  const diff = differences(a, b)
  if (!diff.sameOrigin || diff.rules.some((k) => k !== 'mutation') || a.topics.length !== 1) return null
  for (const w of [a, b]) {
    if (w.commands.some((c) => c.tick !== 0 || (c.kind !== 'inject' && c.kind !== 'rules'))) return null
  }
  const command = a.commands.find((c) => c.kind === 'inject')
  if (!command) return null
  return structuredClone({
    spec: {
      config: a.config,
      event: command.content,
      source: command.source,
      rules: a.rules,
      mutationB: b.rules.mutation,
    },
    phrase: phrase || undefined,
    ...(exactImpact ? { exactImpact: true } : {}),
  })
}
