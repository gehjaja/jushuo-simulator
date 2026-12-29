import { configure, inRange, populate, validateRules } from './world.ts'
import { parseEvent, type EventInput } from './content.ts'
import type { Config, Message, RulesPatch, World } from './types.ts'
import { step } from './step.ts'

export function createWorld(options: Partial<Config> = {}): World {
  const config = configure(options)
  return {
    format: config.knowledge ? 'jushuo/3' : 'jushuo/2',
    config,
    tick: 0,
    rules: validateRules({}),
    branch: { name: '基准分支', parent: null, forkTick: 0 },
    residents: populate(config),
    topics: [],
    messages: [],
    log: [],
    commands: [],
  }
}

export function changeRules(world: World, patch: RulesPatch): World {
  const rules = validateRules(patch, world.rules)
  return { ...world, rules, commands: [...world.commands, { kind: 'rules', tick: world.tick, rules }] }
}

export function inject(world: World, input: EventInput, source = 0): World {
  inRange(source, 0, world.residents.length - 1)
  const { tick } = world
  if (tick === world.config.duration) throw new Error('请回溯后再投放事件')
  if (world.topics.length >= 32) throw new Error('每个世界最多投放 32 条事件')
  const content = parseEvent(input, world.residents[source].agenda)
  const topic = world.topics.length
  const id = world.messages.length
  const root: Message = {
    ...content,
    topic,
    tick,
    id,
    from: source,
    to: source,
    chain: [source],
    hop: 0,
    parent: null,
    mutation: null,
  }
  return {
    ...world,
    residents: world.residents.map((r) => (r.id !== source ? r : { ...r, inbox: [...r.inbox, id] })),
    topics: [...world.topics, { ...content, id: topic, tick, source }],
    messages: [...world.messages, root],
    commands: [...world.commands, { kind: 'inject', tick, content, source }],
    log: [
      ...world.log,
      {
        tick,
        topic,
        actor: source,
        inputs: [],
        selected: id,
        outputs: [id],
        action: 'inject',
        reason: '收到原始事件',
        confidence: 1,
        mood: world.residents[source].mood,
        trustDelta: 0,
        model: false,
      },
    ],
  }
}

export function advance(world: World, ticks = 1): World {
  inRange(ticks, 0, Number.MAX_SAFE_INTEGER)
  const until = Math.min(world.tick + ticks, world.config.duration)
  while (world.tick < until) world = step(world)
  return world
}
