import { changeRules, createWorld, inject } from './engine.ts'
import { step } from './step.ts'
import { inRange } from './world.ts'
import { requireText } from './content.ts'
import { upgrade, legacyView, type Legacy } from './history.ts'
import type { ArchivedEdit, Branch, Command, ModelRecord, RulesPatch, World } from './types.ts'

export const serialize = (world: World) => JSON.stringify(world)

export type Journal = Pick<World, 'format' | 'config' | 'branch' | 'tick' | 'commands'>

// Browser autosave keeps only the inputs needed to rebuild a run. Exported
// snapshots always include the full observable state and audit log as well.
export function journal({ format, config, branch, tick, commands }: World): Journal {
  return { format, config, branch, tick, commands }
}

// Commands on tick t are included in a clone of t. Model records describe the transition to t.
export function replay(world: Journal, tick: number): World {
  const { config, branch, commands } = world
  let next = createWorld(config)
  inRange(world.tick, 0, next.config.duration)
  inRange(tick, 0, world.tick)
  const lineage: Branch = {
    name: requireText(branch.name, 24),
    parent: branch.parent === null ? null : requireText(branch.parent, 24),
    forkTick: Math.min(tick, inRange(branch.forkTick, 0, world.tick)),
  }
  let i = 0
  for (let t = 0; t <= tick; t++) {
    const records: ModelRecord[] = []
    if (t > 0) {
      const archived: ArchivedEdit[] = []
      while (commands[i]?.tick === t && commands[i]?.kind === 'archive') {
        archived.push(commands[i++] as ArchivedEdit)
      }
      while (commands[i]?.tick === t && commands[i]?.kind === 'model') {
        records.push(commands[i++] as Extract<Command, { kind: 'model' }>)
      }
      next = step(next, records, archived)
    }
    while (commands[i]?.tick === t) {
      const cmd = commands[i++]
      if (cmd.kind === 'inject') next = inject(next, cmd.content, cmd.source)
      else if (cmd.kind === 'rules') next = changeRules(next, cmd.rules)
      else throw new Error('无法识别的操作顺序')
    }
  }
  if (tick === world.tick && i !== commands.length) throw new Error('回放时间线不完整')
  return { ...next, branch: lineage }
}

export function fork(world: World, tick: number, name: string, patch: RulesPatch = {}): World {
  const branch = { name: requireText(name, 24), parent: world.branch.name, forkTick: tick }
  const copy = { ...replay(world, tick), branch }
  return Object.keys(patch).length ? changeRules(copy, patch) : copy
}

export function equalJSON(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (k) =>
        Object.hasOwn(b, k) &&
        equalJSON((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    )
  )
}

export function resume(input: Journal): World {
  if (
    (input?.format !== 'jushuo/2' && input?.format !== 'jushuo/3') ||
    !Array.isArray(input.commands) ||
    !input.config ||
    !input.branch
  ) {
    throw new Error('不是可识别的《据说》快照')
  }
  const verified = replay(input, input.tick)
  if (!equalJSON(journal(verified), input)) throw new Error('操作记录与回放结果不一致')
  return verified
}

// Treat a snapshot as untrusted input. Never install supplied resident state or history directly.
export function restore(json: string): World {
  if (json.length > 32 * 1024 * 1024) throw new Error('快照超过 32 MB')
  let input: World | Legacy
  try {
    input = JSON.parse(json)
  } catch {
    throw new Error('快照必须是有效的 JSON 文件')
  }
  if (!input) throw new Error('不是可识别的《据说》快照')
  const verified = resume(input.format === 'jushuo/1' ? upgrade(input) : journal(input))
  if (!equalJSON(input.format === 'jushuo/1' ? legacyView(verified) : verified, input))
    throw new Error('快照与回放结果不一致，请检查文件')
  return verified
}
