import { pairedExperiment, type Experiment } from './core/experiment.ts'
import { rosters, type Assignment } from './core/knowledge.ts'
import { journal, replay } from './core/snapshot.ts'
import { parseEvent } from './core/slots.ts'
import { configure, inRange, validateRules } from './core/world.ts'
import type { World } from './core/types.ts'

export const levels = [0, 20, 40, 50, 60, 80, 100] as const
export const modes: Assignment[] = ['bundle', 'independent']
export type Cell = { mode: Assignment; percent: number }
export function cellKey({ mode, percent }: Cell) {
  return (percent === 0 || percent === 100 ? 'shared' : mode) + '-' + percent
}
export const designCells: Cell[] = levels.flatMap((percent) =>
  modes
    .filter((mode) => mode === 'bundle' || (percent !== 0 && percent !== 100))
    .map((mode) => ({ mode, percent })),
)

// Freeze the intervention before assigning knowledge. With unfamiliar vocabulary
// use structured slots, so the sender's private lexicon cannot change the stimulus.
export function prepare(input: Experiment, focus = 0, response = 0) {
  const config = configure(input.config ?? {})
  const { agenda } = config
  if (!agenda?.length) throw new Error('知情实验至少需要一项日程')
  delete config.knowledge
  const rules = validateRules(input.rules ?? {})
  const { responses, substitutions } = rules.evolution
  if (substitutions.length) throw new Error('知情实验需移除自定义替换，以便追溯说法的来源')
  const item = agenda[inRange(focus, 0, agenda.length - 1)]
  const claim = item.organizer + responses[inRange(response, 0, responses.length - 1)] + item.activity
  if (
    agenda.flatMap((a) => responses.map((r) => a.organizer + r + a.activity)).filter((s) => s === claim)
      .length !== 1
  )
    throw new Error('多项日程可产生同一句说法，无法将首传归因到一项活动')
  const event = parseEvent(input.event)
  if (
    [event.text, event.event, event.impact, event.time, event.location, ...event.modifiers].some((s) =>
      s.includes(claim),
    ) ||
    agenda.some((a) => Object.values(a).some((s) => s.includes(claim)))
  )
    throw new Error('原事件或日程已包含待观察说法，请选另一项活动或处置词')
  const spec = {
    config,
    event,
    source: inRange(input.source ?? 0, 0, config.population - 1),
    ...(input.rules !== undefined ? { rules } : {}),
    mutationB: inRange(input.mutationB ?? 0.8, 0, 1, false),
  }
  return { spec, focus, response, claim }
}
export type Design = ReturnType<typeof prepare>

export function runCell({ spec }: Design, { mode, percent }: Cell, seed: number) {
  const knowledge = { mode, coverage: inRange(percent, 0, 100, false) / 100 }
  return pairedExperiment({ ...spec, config: { ...spec.config, knowledge } }, seed)
}

// Observe a single-injection run. The root is never counted as a transmission.
// Repeated recipients and multiple outgoing copies count once per person per arm.
export function observe(world: World, { claim, focus }: Design) {
  if (world.topics.length !== 1) throw new Error('知情实验每次只跟踪一条投放')
  const prior = rosters(world)[focus]
  if (!prior) throw new Error('缺少焦点活动')
  const received = new Set<number>(),
    relayed = new Set<number>()
  let first: number | null = null,
    inferred = false,
    expanded = false
  const original = world.topics[0].impact === claim
  const match = (id: number) => !original && world.messages[id]?.impact === claim
  for (const m of world.messages) {
    if (m.parent === null) continue
    if (m.mutation === '后果推断') inferred = true
    if (m.mutation === '范围扩大') expanded = true
    if (!match(m.id)) continue
    first ??= m.id
    received.add(m.to)
    if (match(m.parent)) relayed.add(m.from)
  }
  const considered = world.log.some((e) => e.evidence?.evolution?.pool.some((o) => o.id === 'consequence'))
  const retained = world.residents.filter((r) => r.beliefs[0] && match(r.beliefs[0].message)).map((r) => r.id)
  const sorted = (ids: Set<number>) => [...ids].sort((a, b) => a - b)
  return {
    first,
    prior,
    inferred,
    expanded,
    considered,
    received: sorted(received),
    relayed: sorted(relayed),
    retained,
  }
}

// Removing one resident's knowledge must not draw a replacement, change the
// parse of the original event or carry over output from a model or archive.
export function intervene(world: World, design: Design, observation = observe(world, design)) {
  if (world.commands.some((c) => c.kind !== 'rules' && c.kind !== 'inject'))
    throw new Error('无法迁移模型或旧版输出')
  if (observation.first === null) return null
  const m = world.messages[observation.first]
  if (m.mutation !== '后果推断' || !observation.prior.includes(m.from))
    throw new Error('该说法不是基于焦点日程的推断')
  const audiences = rosters(world)
  audiences[design.focus] = audiences[design.focus].filter((id) => id !== m.from)
  return replay(
    {
      ...journal(world),
      format: 'jushuo/3',
      branch: { name: '移除一条日程', parent: world.branch.name, forkTick: 0 },
      config: { ...world.config, knowledge: { mode: 'manual', audiences } },
    },
    world.tick,
  )
}

export function inspect(world: World, design: Design) {
  const observation = observe(world, design)
  const { first, inferred, expanded, considered, received, relayed, retained, prior } = observation
  const counter = intervene(world, design, observation)
  const replacement = counter ? observe(counter, design).first : null
  const message = first === null ? undefined : world.messages[first]
  const changed = counter?.messages.find((m) => m.from === message?.from && m.tick === message?.tick)
  const inferences = [
    ...new Set(world.messages.filter((m) => m.mutation === '后果推断').map((m) => m.impact)),
  ]
  const unaware = (ids: number[]) => ids.filter((id) => !prior.includes(id)).length
  const counts = {
    first,
    actor: message?.from ?? null,
    tick: message?.tick ?? null,
    inferred,
    expanded,
    considered,
    received: received.length,
    relayed: relayed.length,
    retained: retained.length,
    unawareReceived: unaware(received),
    unawareRelayed: unaware(relayed),
    unawareRetained: unaware(retained),
    alternate: replacement === null ? null : counter!.messages[replacement].from,
    inferences,
    instead: changed?.impact ?? null,
  }
  return { observation, counter, counts }
}
export type Counts = ReturnType<typeof inspect>['counts']
export type CoverageRow = { seed: number; baseline: Counts; relaxed: Counts }
