import { equalJSON } from '../core/snapshot.ts'
import { inRange } from '../core/world.ts'
import { createSociety, step, apply } from './engine.ts'
import type { Book, Mode, PlayerMove, Society } from './types.ts'

export function book({ format, config, tick, commands }: Book): Book {
  return { format, config, tick, commands }
}

export function replay(data: Book, until = data.tick) {
  if (
    data?.format !== 'jushuo-society/2' ||
    !data.config ||
    !Array.isArray(data.commands) ||
    data.commands.length > 256
  )
    throw new Error('请使用社会实验室 V2 的世界存档')
  let w = createSociety(data.config)
  inRange(data.tick, 0, w.config.duration)
  inRange(until, 0, data.tick)
  let i = 0
  for (let tick = 0; tick <= until; tick++) {
    if (tick) w = step(w)
    while (data.commands[i]?.tick === tick) {
      const op = data.commands[i++].op
      w = apply(w, op.type === 'move' ? { role: 'resident', id: op.actor } : { role: 'god' }, op)
    }
  }
  if (until === data.tick && !equalJSON(book(w), book(data))) throw new Error('时间线和回放结果不一致')
  return w
}

export function serialize(w: Society, compact = false) {
  return JSON.stringify(compact ? book(w) : w)
}
// Rewind keeps that tick's original commands. Copy the journal without
// this one resident's pending choice so the replacement is validated anew.
export function reviseMove(world: Society, mode: Mode, move: PlayerMove) {
  if (mode.role !== 'resident' || !world.pending[mode.id]) throw new Error('本人没有待执行的选择')
  const actor = mode.id
  const commands = world.commands.filter(
    ({ tick, op }) => tick !== world.tick || op.type !== 'move' || op.actor !== actor,
  )
  return apply(replay({ ...book(world), commands }), mode, { type: 'move', actor, move })
}
export function parseFile(json: string) {
  if (json.length > 64 * 1024 * 1024) throw new Error('文件过大，请导入精简记录')
  try {
    return JSON.parse(json)
  } catch {
    throw new Error('文件应为 JSON 格式')
  }
}
export function restore(json: string): Society {
  const data = parseFile(json)
  if (!data?.format) throw new Error('无法识别存档')
  const w = replay(data)
  if (!equalJSON(Object.hasOwn(data, 'people') ? w : book(w), data))
    throw new Error('存档内容与回放结果不一致')
  return w
}
