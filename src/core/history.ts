import { parseEvent } from './slots.ts'
import { inRange, validateRules } from './world.ts'
import type { ArchivedEdit, Command, Rules, World } from './types.ts'
import type { Journal } from './snapshot.ts'

type OldRules = Omit<Rules, 'evolution'>
type OldCommand =
  Exclude<Command, { kind: 'archive' | 'rules' }> | { kind: 'rules'; tick: number; rules: OldRules }
export type Legacy = Omit<World, 'format' | 'commands' | 'rules'> & {
  format: 'jushuo/1'
  commands: OldCommand[]
  rules: OldRules
}

// Only full exports have enough information to reconstruct historical edits.
// Nothing about their subject matter or the old decision tree is needed.
export function upgrade(old: Legacy): Journal {
  const { config, tick, branch } = old
  if (
    !config ||
    config.agenda !== undefined ||
    !branch ||
    ![old.commands, old.log, old.messages, old.residents].every(Array.isArray)
  ) {
    throw new Error('旧版需要包含消息和决策记录的完整快照')
  }
  inRange(tick, 0, 120)
  const history = new Map<number, ArchivedEdit[]>()
  for (const entry of old.log) {
    if (entry.action !== 'edit') continue
    const msg = old.messages[entry.outputs[0]]
    if (!msg?.mutation) throw new Error('旧版记录缺失改写消息')
    if (msg.mutation === '模型改写') continue
    if (!history.has(entry.tick)) history.set(entry.tick, [])
    history.get(entry.tick)!.push({
      kind: 'archive',
      tick: entry.tick,
      actor: entry.actor,
      topic: entry.topic,
      mutation: msg.mutation,
      content: parseEvent(msg),
    })
  }
  const commands: Command[] = []
  let i = 0
  for (let t = 0; t <= tick; t++) {
    for (const archived of history.get(t) ?? []) commands.push(archived)
    while (old.commands[i]?.tick === t) {
      const cmd = old.commands[i++]
      if (cmd.kind === 'rules') commands.push({ ...cmd, rules: validateRules(cmd.rules) })
      else if (cmd.kind === 'model' || cmd.kind === 'inject') commands.push(cmd)
      else throw new Error('旧版操作类型无效')
    }
  }
  if (i !== old.commands.length) throw new Error('旧版操作时间线不完整')
  return { format: 'jushuo/2', config, branch, tick, commands }
}

function oldRules({ sharing, mutation, authority, maxHops }: Rules): OldRules {
  return { sharing, mutation, authority, maxHops }
}

// Compare every v1 field to the reconstructed result before accepting the import.
export function legacyView(world: World): Legacy {
  const commands: OldCommand[] = []
  for (const cmd of world.commands) {
    if (cmd.kind === 'archive') continue
    commands.push(cmd.kind === 'rules' ? { ...cmd, rules: oldRules(cmd.rules) } : cmd)
  }
  const log = world.log.map((entry) => {
    if (!entry.evidence) return entry
    const { archived, evolution, ...evidence } = entry.evidence
    return { ...entry, evidence }
  })
  return { ...world, format: 'jushuo/1', rules: oldRules(world.rules), commands, log }
}
