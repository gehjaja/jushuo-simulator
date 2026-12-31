// A recipe is a design and a set of expected numbers. Only values obtained
// by a new run are shown in the results UI or exported again as statistics.
import { inRange } from '../core/world.ts'
import { arms, type Arm } from './inquiry.ts'
import { readRows } from './inquiry-catalog.ts'
import { followups, inquiryTable, type BatchPlan, type Measurement } from './inquiry-study.ts'
import { keysOf } from './scenarios.ts'
import { book, parseFile, restore } from './snapshot.ts'

const format = 'jushuo-inquiry-batch/1'
export const recipeLimit = 2 * 1024 * 1024
export function recipeName({ base, actor, topic, first, total, setting }: BatchPlan) {
  const { scenario, rules } = base.config
  return [
    'inquiry',
    scenario,
    topic,
    't' + base.tick,
    'r' + actor,
    'check' + rules.checking,
    setting,
    first,
    total,
  ].join('-')
}
function check(plan: BatchPlan, left: Arm, right: Arm) {
  keysOf(plan, ['base', 'actor', 'topic', 'first', 'total', 'setting'])
  if (!arms.includes(left) || !arms.includes(right) || left === right) throw new Error('请选择两个不同的分支')
  if (typeof plan.setting !== 'string' || !Object.hasOwn(followups, plan.setting))
    throw new Error('无法识别查证后规则')
  inRange(plan.total, 1, 1000)
  inRange(plan.first, 0, 4294967296 - plan.total)
  if (!Array.isArray(plan.base?.commands)) throw new Error('复核方案缺少起点')
  if (plan.base.commands.some((c) => c?.op?.type === 'move')) throw new Error('换种子不能重放居民操作')
  if (plan.base.commands.length > (plan.setting === 'keep' ? 255 : 254)) throw new Error('没有足够的操作容量')
}
export function saveRecipe(plan: BatchPlan, left: Arm, right: Arm, rows: Measurement[]) {
  check(plan, left, right)
  if (rows.length !== plan.total) throw new Error('请等待整批实验完成')
  const expected = inquiryTable(rows)
  readRows(plan, expected)
  // Keep only the replay journal, even when a full world is passed as the base.
  return JSON.stringify({ format, plan: { ...plan, base: book(plan.base) }, left, right, expected })
}
export function openRecipe(text: string) {
  if (text.length > recipeLimit) throw new Error('复核方案不能超过 2 MB')
  const data = parseFile(text)
  if (data?.format !== format || typeof data.expected !== 'string')
    throw new Error('无法识别复核方案格式，请选择「复核方案 JSON」文件。')
  keysOf(data, ['format', 'plan', 'left', 'right', 'expected'])
  const { plan, left, right, expected }: { plan: BatchPlan; left: Arm; right: Arm; expected: string } = data
  check(plan, left, right)
  keysOf(plan.base, ['format', 'config', 'commands', 'tick'])
  const start = restore(JSON.stringify(plan.base))
  inRange(start.tick, 0, start.config.duration - 1)
  inRange(plan.actor, 0, start.people.length - 1)
  inRange(plan.topic, 0, start.issues.length - 1)
  const reference = readRows(plan, expected)
  return { plan, left, right, start, expected: inquiryTable(reference) }
}
export type Recipe = ReturnType<typeof openRecipe>

export function discrepancy(expected: string, rows: Measurement[]) {
  const actual = inquiryTable(rows)
  if (actual === expected) return null
  const a = actual.trimEnd().split('\n')
  const b = expected.trimEnd().split('\n')
  if (a[0] !== b[0] || a.length !== b.length) throw new Error('两次实验的组数或列名不一致')
  for (let i = 1; i < a.length; i++) {
    if (a[i] === b[i]) continue
    const before = b[i].split(',')
    const index = a[i].split(',').findIndex((v, j) => v !== before[j])
    return { seed: rows[i - 1].seed, field: a[0].split(',')[index] }
  }
  return null
}
