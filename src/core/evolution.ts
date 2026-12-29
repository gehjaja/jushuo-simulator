import {
  fields,
  describe,
  defaultQualifiers,
  requireText,
  unknown,
  type Content,
  type Slots,
  type Mutation,
} from './slots.ts'

export const operatorNames = {
  scope: '范围扩大',
  consequence: '后果推断',
  time: '时间偏移',
  place: '地点泛化',
  omit: '省略细节',
  qualify: '修饰膨胀',
  assert: '断言强化',
} as const satisfies Record<string, Mutation>
export type Operator = keyof typeof operatorNames
export const operators = Object.freeze(Object.keys(operatorNames) as Operator[])

export type Activity = { time: string; venue: string; organizer: string; activity: string }
export type Substitution = {
  name: string
  slot: (typeof fields)[number]
  find: string
  replace: string
  weight: number
}
export type Evolution = {
  weights: Record<Operator, number>
  responses: string[]
  qualifiers: string[]
  substitutions: Substitution[]
}
export type EvolutionPatch = Partial<Omit<Evolution, 'weights'>> & { weights?: Partial<Evolution['weights']> }
export type Selection = {
  draw: number
  pool: { id: string; weight: number }[]
  rule: string | null
  detail: string
}

// Reject misspelled keys instead of silently using a different experiment.
function allow(value: unknown, keys: readonly string[], label: string) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error(label + '必须是对象')
  for (const key of Object.keys(value))
    if (!keys.includes(key)) throw new Error(label + '包含未知字段 ' + key)
}
function weight(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error('改写权重须为 0 到 100 的整数')
  return n
}
function phrase(value: unknown, limit: number) {
  return requireText(value, limit).trim()
}
function vocabulary(values: string[], label: string) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 12)
    throw new Error(label + '需提供 1 到 12 项')
  const words = values.map((v) => phrase(v, 40))
  if (new Set(words).size !== words.length) throw new Error(label + '中存在重复词语')
  return words
}
function normalizeSubstitutions(rows: Substitution[]): Substitution[] {
  if (!Array.isArray(rows) || rows.length > 24) throw new Error('最多设置 24 条自定义改写')
  return rows.map((r) => {
    allow(r, ['name', 'slot', 'find', 'replace', 'weight'], '自定义改写')
    if (!fields.includes(r.slot)) throw new Error('只能改写四个核心槽位')
    const find = requireText(r.find, 160),
      replace = requireText(r.replace, 160)
    if (find === replace) throw new Error('替换前后的文字需不同')
    return { name: phrase(r.name, 32), slot: r.slot, find, replace, weight: weight(r.weight) }
  })
}
export function agenda(input: Activity[] = []): Activity[] {
  if (!Array.isArray(input) || input.length > 32) throw new Error('最多设置 32 条公开日程')
  const rows = input.map((a) => {
    allow(a, ['time', 'venue', 'organizer', 'activity'], '日程')
    const row = {
      time: phrase(a.time, 80),
      venue: phrase(a.venue, 80),
      organizer: phrase(a.organizer, 48),
      activity: phrase(a.activity, 80),
    }
    if (Object.values(row).includes(unknown)) throw new Error('请补全日程的时间、场地、组织者和活动')
    return row
  })
  if (new Set(rows.map((r) => JSON.stringify(r))).size !== rows.length) throw new Error('日程中有重复活动')
  return rows
}

// Complete, canonical, independently allocated policy values. Deep patches preserve every unedited weight.
export function evolution(patch: EvolutionPatch = {}, base?: Evolution): Evolution {
  allow(patch, ['weights', 'responses', 'qualifiers', 'substitutions'], '演化规则')
  if (patch.weights !== undefined) allow(patch.weights, operators, '改写权重')
  const weights = {} as Evolution['weights']
  for (const k of operators) {
    const value = patch.weights?.[k]
    weights[k] = weight(value === undefined ? (base?.weights[k] ?? 1) : value)
  }
  return {
    weights,
    responses: vocabulary(
      patch.responses === undefined ? (base?.responses ?? ['取消', '推迟', '调整']) : patch.responses,
      '处置词',
    ),
    qualifiers: vocabulary(
      patch.qualifiers === undefined ? (base?.qualifiers ?? [...defaultQualifiers]) : patch.qualifiers,
      '修饰词',
    ),
    substitutions: normalizeSubstitutions(
      patch.substitutions === undefined ? (base?.substitutions ?? []) : patch.substitutions,
    ),
  }
}

type Edit = { patch: Partial<Slots>; detail: string }
type Option = { id: string; type: Mutation; weight: number; edits: Edit[] }

const uncertain = /可能会?|疑似|也许|预计|大概|或将|据称|计划|有望|似乎|拟于/u
const denied = /不|未|无须|无需|没有|并非|辟谣|否认|不存在|照常|谣传|假消息|传言不实|是否|会否|[吗么?？]/u
const broad = /全面|全部|全域|全场|整体|全天|整晚|所有/u
const disruption =
  /关闭|关停|停用|封闭|中断|停电|停水|停止开放|暂停(?:使用|开放|服务|运营)|停运|熄灭|熄灯|(?:只|仅)关(?!注|系|心)/u
const limited = /仅|只|部分|局部|少数|个别|临时|短时|限时|[零一二三四五六七八九十两百\d]+(?:分钟|小时)/u

// Rules can only inspect ordinary message slots and the recipient's own prior knowledge.
// No source version, score target, topic ID, world or transmission chain is passed in.
function candidates(input: Slots, policy: Evolution, local: readonly Activity[]): Option[] {
  const { event, time, location, impact, modifiers } = input
  const pool: Option[] = []
  function offer(key: Operator, ...edits: Edit[]) {
    const weight = policy.weights[key]
    if (weight && edits.length) pool.push({ id: key, type: operatorNames[key], weight, edits })
  }
  const stated = impact !== unknown && !denied.test(impact) && !uncertain.test(impact)
  const availableLocation = location !== unknown && location !== '附近区域'
  if (stated && !broad.test(impact) && limited.test(impact)) {
    if (availableLocation && disruption.test(impact)) {
      offer('scope', { patch: { impact: '所在场地全面停用' }, detail: '将局部或短时的中断扩大到整个场地' })
    } else {
      const wider = impact.replace(/部分|少数|个别/u, '所有').replace(/局部/u, '全面')
      if (wider !== impact && wider.length <= 500)
        offer('scope', { patch: { impact: wider }, detail: '将有限范围说成普遍情况' })
    }
  }

  // More possible activities never increases this operator's total probability.
  // Divide its own interval evenly over all compatible activity × response combinations.
  if (stated && availableLocation && time !== unknown && broad.test(impact) && disruption.test(impact)) {
    const edits: Edit[] = []
    for (const item of local) {
      if (item.time !== time || !location.startsWith(item.venue)) continue
      for (const response of policy.responses) {
        const result = item.organizer + response + item.activity
        if (result !== impact)
          edits.push({
            patch: { impact: result },
            detail:
              '匹配个人日程「' +
              item.time +
              ' · ' +
              item.venue +
              ' · ' +
              item.organizer +
              ' · ' +
              item.activity +
              '」，抽取处置词「' +
              response +
              '」',
          })
      }
    }
    offer('consequence', ...edits)
  }
  if (time !== unknown)
    offer('time', { patch: { time: time === '明天' ? '今天' : '明天' }, detail: '将时间转述为另一天' })
  if (availableLocation) offer('place', { patch: { location: '附近区域' }, detail: '用模糊区域代替具体地点' })
  if (impact !== unknown) offer('omit', { patch: { impact: unknown }, detail: '省略影响槽位' })
  if (modifiers.length < 12)
    offer(
      'qualify',
      ...policy.qualifiers
        .filter((word) => !modifiers.includes(word))
        .map((word) => ({
          patch: { modifiers: [...modifiers, word] },
          detail: '追加修饰词「' + word + '」',
        })),
    )
  const stronger: Edit[] = []
  for (const field of ['event', 'impact'] as const) {
    const before = field === 'event' ? event : impact
    const after = before.replace(uncertain, '').trim()
    if (!denied.test(before) && after && after !== before && before.match(uncertain)) {
      stronger.push({
        patch: { [field]: after },
        detail: '删除不确定措辞「' + before.match(uncertain)![0] + '」',
      })
    }
  }
  offer('assert', ...stronger)
  for (const [index, r] of policy.substitutions.entries()) {
    const before = input[r.slot]
    if (!r.weight || before === unknown || !before.includes(r.find)) continue
    // Literal search and replacement only. "$&", slashes and regex syntax are ordinary data.
    const after = before.replaceAll(r.find, () => r.replace)
    if (after === before || !after.trim() || after.length > 500) continue
    pool.push({
      id: 'custom:' + index,
      type: '自定义改写',
      weight: r.weight,
      edits: [
        {
          patch: { [r.slot]: after },
          detail: r.name + ' · 「' + r.find + '」改为「' + r.replace + '」',
        },
      ],
    })
  }
  return pool
}

export function optionsFor(input: Slots, policy: Evolution, local: readonly Activity[] = []) {
  return candidates(input, policy, local).map(({ id, type, weight, edits }) => ({
    id,
    weight,
    possibilities: edits.length,
    label: id.startsWith('custom:') ? policy.substitutions[Number(id.slice(7))].name : type,
  }))
}

export function rewrite(
  value: Slots & { text?: string },
  draw: number,
  policy: Evolution = evolution(),
  local: readonly Activity[] = [],
): { type: Mutation | null; content: Content; selection: Selection } {
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new Error('抽样值必须在 [0, 1) 内')
  const { event, time, location, impact, modifiers } = value
  const original = { event, time, location, impact, modifiers: [...modifiers] }
  const pool = candidates(original, policy, local)
  const selection: Selection = {
    draw,
    pool: pool.map(({ id, weight }) => ({ id, weight })),
    rule: null,
    detail: '无适用的演化规则，原样转发',
  }
  let cursor = draw * pool.reduce((sum, r) => sum + r.weight, 0)
  for (const rule of pool) {
    if (cursor < rule.weight) {
      const index = Math.min(rule.edits.length - 1, Math.floor((cursor / rule.weight) * rule.edits.length))
      const { patch, detail } = rule.edits[index]
      const next = { ...original, ...patch }
      return {
        type: rule.type,
        content: { ...next, text: describe(next) },
        selection: { ...selection, rule: rule.id, detail },
      }
    }
    cursor -= rule.weight
  }
  return { type: null, content: { ...original, text: value.text ?? describe(original) }, selection }
}
