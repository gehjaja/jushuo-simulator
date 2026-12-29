import { configure, inRange, populate } from '../core/world.ts'
import { requireText } from '../core/slots.ts'
import { unit } from '../core/random.ts'
import type {
  Citizen,
  Config,
  Contact,
  Issue,
  IssueInput,
  Mechanism,
  Mind,
  Policy,
  Prompt,
  Scene,
  Settings,
} from './types.ts'

export const scenarios = {
  morning: {
    title: '早八取消了吗？',
    kind: 'coordination',
    theme: '信念与行动',
    description: '一条未经证实的群消息，能让多少不相信它的人也选择缺席？',
    claim: '明天的早八课取消了',
    yes: '不去上课',
    no: '照常到课',
    truth: false,
    fact: '教务处排课表仍有明早八点的课。',
  },
  ballot: {
    title: '最后一张选票',
    kind: 'vote',
    theme: '投票与责任',
    description: '两方底票相同。居民各自决定是否花时间投票，一票有多大机会改变结局？',
    claim: '这次表决已经没有悬念',
    yes: '弃权',
    no: '投票',
    truth: false,
    fact: '开票前两方的底票相同，结果尚未确定。',
  },
  party: {
    title: '没有人愿意开团',
    kind: 'join',
    theme: '协调与等待',
    description: '每个人都有参加意愿，但会等够了人才报名。第一个报名者能否改变局面？',
    claim: '已有足够的人报名组团',
    yes: '报名',
    no: '等待',
    truth: false,
    fact: '报名表一开始为空，达到三成人数后成团。',
  },
  witness: {
    title: '第一个说真话的人',
    kind: 'coordination',
    theme: '少数与共识',
    description: '错误的闭馆消息已经流传。一位居民拿到原始排班，能否说服身边的人？',
    claim: '图书馆今晚提前闭馆',
    yes: '放弃自习',
    no: '前往自习',
    truth: false,
    fact: '今晚图书馆按原计划开放至 22 点。',
  },
  liar: {
    title: '完美的谎言',
    kind: 'coordination',
    theme: '信誉与背叛',
    description: '同一条未经证实的通知由全社区高度信任的人发出。核实后信誉能否维持？',
    claim: '社团补贴已取消',
    yes: '放弃申请',
    no: '提交申请',
    truth: false,
    fact: '补贴申请窗口仍在正常受理。',
  },
  erasure: {
    title: '消失的历史',
    kind: 'coordination',
    theme: '记忆与档案',
    description: '第 3 步删除原始记录，保留个人记忆。还会有人继续转述吗？',
    claim: '旧礼堂将永久关闭',
    yes: '另找场地',
    no: '保留预约',
    truth: false,
    fact: '礼堂维护后会重新开放，预约仍然有效。',
  },
  babel: {
    title: '巴别塔',
    kind: 'meaning',
    theme: '语义与分歧',
    description: '东区和西区听到同一个词“开放”。邻里互动会让它逐渐变成两种意思吗？',
    claim: '“开放”表示可以直接入场',
    yes: '直接入场',
    no: '先预约',
    truth: false,
    fact: '场馆公告中的“开放”指开放预约。',
  },
  utopia: {
    title: '乌托邦',
    kind: 'commons',
    theme: '资源与冲突',
    description: '物资足够每人使用两份，居民仍有不同偏好。分配意见会引发冲突吗？',
    claim: '公共物资将出现短缺',
    yes: '先行储备',
    no: '按需领取',
    truth: false,
    fact: '物资库存可覆盖每人两份的需求。',
  },
  custom: {
    title: '自定义实验',
    kind: 'coordination',
    theme: '开放命题',
    description: '指定待判断的说法、事实与两种行动，再观察消息如何传播。',
    claim: '明天渡轮停航',
    yes: '改走公路',
    no: '按时乘船',
    truth: false,
    fact: '渡轮按原班次运行。',
  },
} as const satisfies Record<
  Scene,
  IssueInput & { title: string; kind: Mechanism; theme: string; description: string }
>
export const sceneIds = Object.keys(scenarios) as Scene[]
export const signalLabels = {
  both: '发言与行动',
  speech: '只看发言',
  actions: '只看行动',
  none: '两者都不看',
} as const
export function localOpening(scene: Scene) {
  return scenarios[scene].kind === 'coordination' && scene !== 'witness'
}
export const defaults: Policy = {
  pressure: 0.82,
  sharing: 0.64,
  checking: 0.055,
  mutation: 0.16,
  capacity: 10,
  resources: 1.25,
  open: false,
  institution: false,
  countVoices: false,
}
function bool(value: boolean) {
  if (typeof value !== 'boolean') throw new Error('请使用布尔值')
  return value
}
export function keysOf(value: unknown, fields: string[]) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !fields.includes(k))
  )
    throw new Error('实验参数含有未知字段')
}
export function policy(patch: Partial<Policy>, base = defaults): Policy {
  keysOf(patch, [...Object.keys(defaults), 'peerEvidence'])
  const p = { ...base, ...patch }
  if (
    Object.hasOwn(p, 'peerEvidence') &&
    (typeof p.peerEvidence !== 'string' || !Object.hasOwn(signalLabels, p.peerEvidence))
  )
    throw new Error('群体预期的依据无效')
  return {
    // Omission means both channels, also preserving older journals byte for byte.
    ...(p.peerEvidence ? { peerEvidence: p.peerEvidence } : {}),
    pressure: inRange(p.pressure, 0, 1, false),
    sharing: inRange(p.sharing, 0, 1, false),
    checking: inRange(p.checking, 0, 1, false),
    mutation: inRange(p.mutation, 0, 1, false),
    capacity: inRange(p.capacity, 1, 30),
    resources: inRange(p.resources, 0, 3, false),
    open: bool(p.open),
    institution: bool(p.institution),
    countVoices: bool(p.countVoices),
  }
}
export function issueInput(input: IssueInput): IssueInput {
  const text = (s: string, limit = 160) => requireText(s, limit).trim()
  const { claim, fact, truth, yes, no } = input
  if (text(yes, 20) === text(no, 20)) throw new Error('请设置两种不同的行动')
  return {
    claim: text(claim),
    yes: text(yes, 20),
    no: text(no, 20),
    truth: bool(truth),
    fact: text(fact, 240),
  }
}
export function setup(options: Settings = {}): Config {
  keysOf(options, [
    'scenario',
    'seed',
    'population',
    'density',
    'duration',
    'rules',
    'custom',
    'firstSpeaker',
    'audience',
  ])
  const scenario = options.scenario === undefined ? 'morning' : options.scenario
  if (!sceneIds.includes(scenario)) throw new Error('未知剧本')
  if (options.audience !== undefined && options.audience !== 'all' && options.audience !== 'neighbors')
    throw new Error('首发范围无效')
  if (options.audience === 'neighbors' && !localOpening(scenario)) throw new Error('此剧本已有固定的首发方式')
  const population = inRange(options.population === undefined ? 30 : options.population, 6, 60)
  const specific: Partial<Policy> =
    scenario === 'utopia'
      ? { resources: 2, pressure: 0.42 }
      : scenario === 'babel'
        ? { mutation: 0.32 }
        : scenario === 'party'
          ? { pressure: 0.65 }
          : scenario === 'morning'
            ? { pressure: 0.9 }
            : {}
  if (options.custom !== undefined && scenario !== 'custom') throw new Error('请先选择自定义实验')
  const rules = policy(options.rules === undefined ? {} : options.rules, { ...defaults, ...specific })
  return {
    scenario,
    population,
    seed: inRange(options.seed === undefined ? 42 : options.seed, 0, 4294967295),
    density: inRange(options.density === undefined ? 0.2 : options.density, 0, 1, false),
    duration: inRange(options.duration === undefined ? 12 : options.duration, 4, 48),
    firstSpeaker: inRange(options.firstSpeaker === undefined ? 0 : options.firstSpeaker, 0, population - 1),
    ...(options.audience === 'neighbors' ? { audience: options.audience } : {}),
    rules,
    ...(scenario === 'custom' ? { custom: issueInput(options.custom ?? scenarios.custom) } : {}),
  }
}
export function opening(config: Config) {
  const scene = scenarios[config.scenario]
  const issue: Issue = {
    ...issueInput(config.custom ?? scene),
    id: 0,
    mechanism: scene.kind,
    opened: 0,
    onFile: true,
    erased: null,
  }
  return { issues: [issue], rules: { ...config.rules } }
}
export function promptFor({ id, claim, yes, no, mechanism }: Prompt): Prompt {
  return { id, claim, yes, no, mechanism }
}
export function newMind(issue: Issue, person: Pick<Citizen, 'traits' | 'neighborhood'>): Mind {
  const { traits, neighborhood } = person
  return {
    prompt: promptFor(issue),
    belief: 0.5,
    expectation: 0.5,
    act: false,
    reason: '尚未行动',
    voices: 0,
    sources: 0,
    assumed: 0,
    heard: 0,
    term: issue.mechanism === 'meaning' ? (neighborhood === '东区' ? 0.54 : 0.46) : null,
    desire: unit(0.68 + 0.32 * traits.interest),
    used: [],
    sent: [],
    lastCheck: -1,
    peerCount: 0,
    score: 0,
    threshold: 0.5,
  }
}
export const interests = ['运动', '读书', '艺术', '公益']
export function relationKind(trust: number): Contact['kind'] {
  return trust < 0.26 ? '敌对' : trust >= 0.63 ? '朋友' : '陌生人'
}
export function makeCitizens(config: Config, issues: Issue[]): Citizen[] {
  const { population, density, seed, duration, scenario, firstSpeaker } = config
  const data = populate(
    configure({
      template: scenario === 'utopia' ? 'community' : 'campus',
      population,
      density,
      seed,
      duration,
    }),
  )
  const interest = (id: number) => interests[Math.min(3, Math.floor(data[id].traits.interest * 4))]
  return data.map(({ id, name, role, position, traits, mood, relations }) => {
    const neighborhood = position[0] >= 50 ? ('东区' as const) : ('西区' as const)
    const contacts = relations.map(({ to: id, trust, authority }) => {
      const prestige = scenario === 'liar' && id === firstSpeaker
      const edge = prestige ? 0.99 : trust
      return {
        id,
        name: data[id].name,
        kind: relationKind(edge),
        trust: edge,
        initial: edge,
        allied: false,
        excluded: false,
        affinity: unit(1 - Math.abs(data[id].traits.interest - traits.interest)),
        interest: interest(id),
        prestige: prestige ? 1 : authority,
      }
    })
    if (scenario === 'liar' && id !== firstSpeaker && !contacts.some((c) => c.id === firstSpeaker))
      contacts.push({
        id: firstSpeaker,
        name: data[firstSpeaker].name,
        kind: '朋友',
        trust: 0.99,
        initial: 0.99,
        allied: false,
        excluded: false,
        affinity: 0.5,
        interest: interest(firstSpeaker),
        prestige: 1,
      })
    const minds = issues.map((issue) =>
      newMind(config.audience === 'neighbors' ? { ...issue, claim: '', yes: '', no: '' } : issue, {
        traits,
        neighborhood,
      }),
    )
    return {
      id,
      name,
      role,
      traits,
      mood,
      position,
      neighborhood,
      interest: interest(id),
      contacts,
      minds,
      inbox: [],
      memory: [],
      signals: [],
      organization: null,
      roster: [],
      barred: [],
      delegate: null,
      endorse: [],
      penalties: [],
    }
  })
}
