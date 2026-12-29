import { createWorld, inject, advance, changeRules } from './engine.ts'
import { fork } from './snapshot.ts'
import { campus, campusText, inRange } from './world.ts'
import type { Config, RulesPatch, World } from './types.ts'
import type { EventInput } from './content.ts'

export type Experiment = {
  config?: Partial<Config>
  source?: number
  event: EventInput
  rules?: RulesPatch
  mutationB?: number
}
export type Pair = { baseline: World; relaxed: World }

// Observer settings deliberately live outside Experiment. Both arms share the same
// intervention and population. Only B's mutation propensity is changed at T+00.
export function pairedExperiment(spec: Experiment, seed?: number): Pair {
  const { event, config = {}, source = 0, rules = {}, mutationB = 0.8 } = spec
  inRange(mutationB, 0, 1, false)
  let world = createWorld(seed === undefined ? config : { ...config, seed })
  if (Object.keys(rules).length) world = changeRules(world, rules)
  const initial = inject(world, event, source)
  const baseline = advance(initial, initial.config.duration)
  const name =
    mutationB > baseline.rules.mutation
      ? '放宽篡改'
      : mutationB === baseline.rules.mutation
        ? '重复验证'
        : '收紧篡改'
  const branch = fork(baseline, 0, name, { mutation: mutationB })
  return { baseline, relaxed: advance(branch, branch.config.duration) }
}

export function campusExperiment(seed = campus.seed) {
  return pairedExperiment({ event: campusText }, seed)
}
