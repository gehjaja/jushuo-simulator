export const fields = ['event', 'time', 'location', 'impact'] as const
export type Slots = Record<(typeof fields)[number], string> & { modifiers: string[] }
export type Content = Slots & { text: string }
export type EventInput = string | (Omit<Slots, 'modifiers'> & { text?: string; modifiers?: string[] })
export type Mutation =
  | '范围扩大'
  | '后果推断'
  | '时间偏移'
  | '修饰膨胀'
  | '地点泛化'
  | '省略细节'
  | '断言强化'
  | '自定义改写'
  | '模型改写'
export const unknown = '未说明'

export function requireText(value: unknown, max = 500): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`请填写 1 到 ${max} 个字符`)
  }
  return value
}

export function describe({ time, event, location, impact, modifiers }: Slots) {
  const prefix = modifiers.length ? modifiers.join('、') + '，' : ''
  const place =
    location !== unknown && !event.includes(location) && !impact.includes(location)
      ? '，地点在' + location
      : ''
  return prefix + (time === unknown ? '' : time) + event + place + (impact === unknown ? '' : '，' + impact)
}

export const defaultQualifiers: readonly string[] = Object.freeze([
  '据说',
  '内部消息',
  '紧急通知',
  '听说已经确认',
  '务必转告',
  '刚收到消息',
])

type Vocabulary = readonly { venue: string; time: string }[]

// A public schedule may help tokenize an unfamiliar literal mention at input time.
// Never supply missing facts. If several distinct new terms match, leave it to the user.
function knownTerm(text: string, detected: string | undefined, terms: string[]) {
  const matches = [...new Set(terms.filter((s) => text.includes(s)))]
  const unique = matches.filter((s) => !matches.some((other) => other !== s && other.includes(s)))
  if (unique.length === 1 && (!detected || unique[0].includes(detected))) return unique[0]
  return detected || unknown
}

// Keep ambiguous prose intact. The operator can override each extracted field.
function extract(text: string, hints: Vocabulary): Slots {
  const when = text.match(
    /(?:(?:今天|明天|今晚|明晚|明早|今早|昨晚|本周[一二三四五六日天]|周[一二三四五六日天])?(?:早上|上午|中午|下午|傍晚|晚上|晚)?\s*(?:[零一二三四五六七八九十两百\d]{1,3}[点时](?:半|\d+分)?|\d{1,2}[:：]\d\d)|今晚|明晚|明早|今早|昨晚|明天|今天|周[一二三四五六日天])/u,
  )
  const place = text.match(
    /(?:操场)?(?:看台|跑道)|操场|体育馆|教学楼|图书馆|报告厅|礼堂|食堂|校门口?|宿舍(?:楼)?|实验室|社区中心|广场|公园/u,
  )?.[0]
  const location = knownTerm(
    text,
    place,
    hints.map((a) => a.venue),
  )
  const parts = text
    .trim()
    .split(/[，,。；;！!\n]/u)
    .map((s) => s.trim())
    .filter(Boolean)
  const modifiers: string[] = []
  while (parts.length > 1 && defaultQualifiers.includes(parts[0])) {
    const prefix = parts.shift()!
    if (!modifiers.includes(prefix)) modifiers.push(prefix)
  }
  const time = knownTerm(
    text,
    when?.[0].trim(),
    hints.map((a) => a.time),
  )
  if (parts.length > 1 && parts[0] === time) parts.shift()
  const [part, ...rest] = parts
  const event = (time !== unknown ? part?.replace(time, '').trim() : part) || part || text.trim()
  return { event, time, location, impact: rest.join('，') || unknown, modifiers }
}

export function parseEvent(input: EventInput, hints: Vocabulary = []): Content {
  if (typeof input === 'string') return { ...extract(requireText(input), hints), text: input }
  if (!input || typeof input !== 'object') throw new Error('事件格式错误')
  const qualifiers = input.modifiers ?? []
  if (!Array.isArray(qualifiers) || qualifiers.length > 12) throw new Error('修饰词最多 12 个')
  const slots: Slots = {
    event: requireText(input.event),
    time: requireText(input.time),
    location: requireText(input.location),
    impact: requireText(input.impact),
    modifiers: [...new Set(qualifiers.map((s) => requireText(s, 40)))],
  }
  return { ...slots, text: input.text === undefined ? describe(slots) : requireText(input.text, 3000) }
}

export function variantKey(value: Slots) {
  return JSON.stringify([...fields.map((f) => value[f]), [...value.modifiers].sort()])
}

export function distortion(original: Slots, copy: Slots & { hop: number }) {
  const slots = fields.filter((f) => original[f] !== copy[f]).length / fields.length
  const inflation = Math.min(1, Math.max(0, copy.modifiers.length - original.modifiers.length) / 4)
  const distance = Math.min(copy.hop / 10, 1)
  const score = Math.round((0.7 * slots + 0.2 * inflation + 0.1 * distance) * 10000) / 10000
  return { slots, inflation, distance, score }
}
