import { requireText } from './content.ts'
import { agenda, evolution } from './evolution.ts'
import { planAudience, validateKnowledge } from './knowledge.ts'
import { randomStream, round, unit } from './random.ts'
import type { Config, Resident, Rules, RulesPatch, Traits } from './types.ts'

export const campusText = '今晚八点天文社试拍星空，只关闭操场看台灯十分钟'
export const campus: Config = {
  name: '青禾校园',
  template: 'campus',
  seed: 20250204,
  population: 30,
  density: 0.14,
  startTime: '18:00',
  minutesPerTick: 10,
  duration: 12,
}
export const community: Config = {
  name: '邻里社区',
  template: 'community',
  seed: 2025,
  population: 20,
  density: 0.2,
  startTime: '08:00',
  minutesPerTick: 15,
  duration: 16,
}
export const defaults: Rules = {
  sharing: 0.82,
  mutation: 0.2,
  authority: 0.5,
  maxHops: 8,
  evolution: evolution(),
}

export function inRange(n: number, low: number, high: number, integer = true) {
  if (!Number.isFinite(n) || n < low || n > high || (integer && !Number.isInteger(n))) {
    throw new Error(`数值需介于 ${low} 和 ${high} 之间${integer ? '，且为整数' : ''}`)
  }
  return n
}

export function configure(options: Partial<Config>): Config {
  const c = { ...(options.template === 'community' ? community : campus), ...options }
  const activities = agenda(c.agenda)
  if (!['campus', 'community'].includes(c.template)) throw new Error('找不到该世界模板')
  if (typeof c.startTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.startTime))
    throw new Error('起始时间格式应为 HH:mm')
  return {
    name: requireText(c.name, 24),
    template: c.template,
    seed: inRange(c.seed, 0, 4294967295),
    population: inRange(c.population, 2, 120),
    density: inRange(c.density, 0, 1, false),
    startTime: c.startTime,
    minutesPerTick: inRange(c.minutesPerTick, 1, 60),
    duration: inRange(c.duration, 1, 120),
    ...(activities.length ? { agenda: activities } : {}),
    ...(c.knowledge === undefined
      ? {}
      : { knowledge: validateKnowledge(c.knowledge, c.population, activities.length) }),
  }
}

export function validateRules(patch: RulesPatch, base: Rules = defaults): Rules {
  if (
    !patch ||
    typeof patch !== 'object' ||
    Array.isArray(patch) ||
    Object.keys(patch).some((k) => !Object.hasOwn(defaults, k))
  )
    throw new Error('存在未知的传播规则')
  const r = { ...base, ...patch }
  return {
    sharing: inRange(r.sharing, 0, 1, false),
    mutation: inRange(r.mutation, 0, 1, false),
    authority: inRange(r.authority, 0, 1, false),
    maxHops: inRange(r.maxHops, 1, 20),
    evolution: evolution(patch.evolution, base.evolution),
  }
}

// Stable positions also give nearby peers a higher chance to know each other.
const layout: [number, number][] = [
  [42, 47],
  [11, 11],
  [29, 9],
  [47, 13],
  [65, 8],
  [81, 12],
  [94, 19],
  [19, 30],
  [36, 28],
  [56, 31],
  [73, 28],
  [86, 36],
  [6, 43],
  [24, 49],
  [65, 47],
  [78, 51],
  [94, 55],
  [12, 66],
  [31, 66],
  [48, 65],
  [60, 69],
  [72, 67],
  [87, 73],
  [6, 85],
  [21, 84],
  [37, 88],
  [51, 85],
  [65, 89],
  [79, 87],
  [94, 89],
]

function coordinates(id: number, count: number): [number, number] {
  if (count === 30) return [...layout[id]]
  const columns = Math.ceil(Math.sqrt(count * 1.45))
  const rows = Math.ceil(count / columns)
  const row = Math.floor(id / columns)
  const size = Math.min(columns, count - row * columns)
  const x = (((id % columns) + (row % 2 ? 0.62 : 0.38)) * 100) / size
  const y = ((row + 0.5) * 100) / rows
  return [round(x), round(y)]
}

const names = (
  '林知夏 陈宇 周可 张辰 苏晴 吴昊 李思雨 许言 沈星河 赵一诺 方远 夏桐 陆川 叶小满 ' +
  '王浩 白露 何沐 顾然 陈曦 韩松 江悦 刘扬 杨帆 唐宁 贺子轩 姜禾 徐嘉 程野 秦安 宋瑶'
).split(' ')
export const residentName = (id: number) => names[id] ?? '居民' + (id + 1)
const roles = {
  campus: [
    '天文社社长',
    '学生会干事',
    '大一学生',
    '辅导员',
    '校报记者',
    '田径队员',
    '社团成员',
    '班长',
    '广播站成员',
    '宿舍长',
  ],
  community: [
    '社区志愿者',
    '居民',
    '店主',
    '居委会主任',
    '物业职员',
    '退休教师',
    '居民',
    '楼栋长',
    '快递员',
    '居民',
  ],
}
function tagsFor(t: Traits) {
  return [
    t.extraversion > 0.55 ? '健谈' : '内敛',
    t.skepticism > 0.62 ? '审慎' : t.conformity > 0.55 ? '随和' : '独立',
    t.emotion > 0.6 ? '敏感' : t.honesty > 0.62 ? '坦率' : '沉稳',
  ]
}

export function populate(config: Config): Resident[] {
  const audience = planAudience(config).map((ids) => new Set(ids))
  const random = randomStream(config.seed)
  const attribute = () => round(0.1 + random() * 0.8)
  const residents = Array.from({ length: config.population }, (_, id): Resident => {
    const known = config.agenda?.filter((_, index) => audience[index].has(id))
    const traits = {
      extraversion: attribute(),
      skepticism: attribute(),
      conformity: attribute(),
      honesty: attribute(),
      emotion: attribute(),
      memory: attribute(),
      interest: attribute(),
    }
    return {
      id,
      name: residentName(id),
      role: roles[config.template][id % 10],
      tags: tagsFor(traits),
      traits,
      position: coordinates(id, config.population),
      mood: round(0.2 + traits.emotion * 0.38),
      relations: [],
      beliefs: {},
      inbox: [],
      ...(known?.length ? { agenda: known.map((item) => ({ ...item })) } : {}),
    }
  })

  // Rank ordered pairs once. Changing just the density preserves the lower-density edges.
  const candidates = []
  for (const a of residents) {
    for (const b of residents) {
      if (a.id === b.id) continue
      const dx = (a.position[0] - b.position[0]) * 1.65
      const dy = a.position[1] - b.position[1]
      const rank = Math.sqrt(dx ** 2 + dy ** 2) + random() * 40
      candidates.push({ a, b, rank })
    }
  }
  candidates.sort((x, y) => x.rank - y.rank)
  for (const { a, b } of candidates.slice(0, Math.round(config.density * candidates.length))) {
    const roll = random()
    const kind = roll < 0.08 ? '敌对' : roll < 0.36 ? '陌生人' : '朋友'
    const trust = round((kind === '敌对' ? 0.05 : kind === '朋友' ? 0.64 : 0.32) + random() * 0.3)
    const authority = unit((/员$|长$|主任|教师/.test(b.role) ? 0.58 : 0.1) + random() * 0.4)
    a.relations.push({ to: b.id, kind, trust, initialTrust: trust, authority })
  }
  return residents
}
