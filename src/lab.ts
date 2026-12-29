import { advance } from './core/engine.ts'
import { campusExperiment, type Pair } from './core/experiment.ts'
import { fork, journal, replay, restore, resume, type Journal } from './core/snapshot.ts'
import { inRange } from './core/world.ts'
import { requireText } from './core/slots.ts'
import type { Config, RulesPatch, World } from './core/types.ts'

export type Run = { world: World; cursor: number; group: number; topic: number; impactTarget?: string }
export type Lab = { active: number; runs: Run[] }

function run(world: World, group: number): Run {
  return { world, group, cursor: world.tick, topic: Math.max(0, world.topics.length - 1) }
}

export function demo(): Lab {
  const { baseline, relaxed } = campusExperiment()
  return { active: 0, runs: [run(replay(baseline, 5), 0), run(replay(relaxed, 5), 0)] }
}

type SavedRun = Omit<Run, 'world'> & { journal: Journal }

export function saveLab(lab: Lab): string {
  return JSON.stringify({
    active: lab.active,
    runs: lab.runs.map(({ world, ...view }) => ({ ...view, journal: journal(world) })),
  })
}

export function loadLab(json: string): Lab {
  const lab: { active: number; runs: (Run | SavedRun)[] } = JSON.parse(json)
  if (!Array.isArray(lab.runs) || !lab.runs.length) throw new Error('未找到分支')
  const runs = lab.runs.map((item) => {
    const world = 'journal' in item ? resume(item.journal) : restore(JSON.stringify(item.world))
    return {
      world,
      cursor: inRange(item.cursor, 0, world.tick),
      group: inRange(item.group, 0, Number.MAX_SAFE_INTEGER),
      topic: inRange(item.topic, 0, Math.max(0, world.topics.length - 1)),
      ...(item.impactTarget === undefined ? {} : { impactTarget: requireText(item.impactTarget, 168) }),
    }
  })
  return { active: inRange(lab.active, 0, runs.length - 1), runs }
}

export function watch(lab: Lab): World {
  const { cursor, world } = lab.runs[lab.active]
  return cursor === world.tick ? world : replay(world, cursor)
}

export function selectTopic(lab: Lab, topic: number): Lab {
  inRange(topic, 0, watch(lab).topics.length - 1)
  return { ...lab, runs: lab.runs.map((r, i) => (i === lab.active ? { ...r, topic } : r)) }
}

export function move(lab: Lab, cursor: number): Lab {
  const runs = [...lab.runs]
  const current = runs[lab.active]
  const { world } = current
  inRange(cursor, 0, world.config.duration)
  runs[lab.active] = {
    ...current,
    cursor,
    world: cursor > world.tick ? advance(world, cursor - world.tick) : world,
  }
  return { ...lab, runs }
}

export function previewEnd({ world }: Run) {
  return advance(world, world.config.duration - world.tick)
}

export function addRun(lab: Lab, world: World, group?: number): Lab {
  const next = group ?? Math.max(...lab.runs.map((r) => r.group)) + 1
  return { active: lab.runs.length, runs: [...lab.runs, run(world, next)] }
}

export function addPair(lab: Lab, pair: Pair, topic: number, impactTarget?: string): Lab {
  const group = Math.max(...lab.runs.map((r) => r.group)) + 1
  const next = [pair.baseline, pair.relaxed].map((w) => ({
    ...run(w, group),
    topic: inRange(topic, 0, w.topics.length - 1),
    ...(impactTarget ? { impactTarget: requireText(impactTarget, 168) } : {}),
  }))
  return { active: lab.runs.length, runs: [...lab.runs, ...next] }
}

export function uniqueName(lab: Lab, base = '实验分支') {
  const { group } = lab.runs[lab.active]
  let index = 1
  const names = new Set(lab.runs.filter((r) => r.group === group).map((r) => r.world.branch.name))
  while (names.has(base + ' ' + index)) index++
  return base + ' ' + index
}

export function branchOff(lab: Lab, cursor: number, name: string, patch: RulesPatch): Lab {
  const { world, group, topic } = lab.runs[lab.active]
  if (lab.runs.some((r) => r.group === group && r.world.branch.name === name.trim()))
    throw new Error('该世界中已有同名分支')
  const copy = fork(world, cursor, name.trim(), patch)
  const next = addRun(lab, copy, group)
  if (topic < copy.topics.length) next.runs[next.active].topic = topic
  return next
}

// The original timeline is never truncated, even if a rule is edited during a replay.
export function edit(lab: Lab, fn: (world: World) => World): Lab {
  const { world, cursor } = lab.runs[lab.active]
  const next = cursor < world.tick ? branchOff(lab, cursor, uniqueName(lab, '回溯分支'), {}) : lab
  const before = next.runs[next.active]
  const updated = fn(before.world)
  const topic = updated.topics.length > before.world.topics.length ? updated.topics.length - 1 : before.topic
  const runs = [...next.runs]
  runs[next.active] = { ...before, world: updated, topic }
  return { ...next, runs }
}

export function localTime(config: Config, tick: number) {
  const [h, m] = config.startTime.split(':').map(Number)
  const total = 60 * h + m + config.minutesPerTick * tick
  const days = Math.floor(total / 1440)
  const prefix = days === 0 ? '' : days === 1 ? '次日 ' : `第 ${days + 1} 天 `
  return (
    prefix + String(Math.floor(total / 60) % 24).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
  )
}
