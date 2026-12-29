import { inRange } from '../core/world.ts'
import { localSeed } from '../core/random.ts'
import { authorized, enact, residentView } from './access.ts'
import { decide, viewOf, weigh } from './cognition.ts'
import { announce, erase, notifyPolicy, official, transmit } from './messages.ts'
import { record } from './metrics.ts'
import { makeCitizens, newMind, opening, policy, setup, signalLabels } from './scenarios.ts'
import { adapt, organize } from './social.ts'
import type { Citizen, Mode, Operation, Settings, Society, Speech } from './types.ts'

const all = (w: Society) => w.people.map((p) => p.id)
function updateFacts(w: Society) {
  const i = w.issues[0]
  if (i.mechanism === 'join') {
    const signed = w.people.filter((p) => p.minds[0].act).length
    const quorum = Math.ceil(w.people.length * 0.3)
    const truth = signed >= quorum
    w.issues[0] = {
      ...i,
      truth,
      ...(i.onFile ? { fact: `第 ${w.tick} 步有 ${signed} 人报名，满 ${quorum} 人成团。` } : {}),
    }
  }
  if (i.mechanism === 'commons') {
    // Shortage is defined against the basic one-unit entitlement. Extra reserves
    // can make actual demand exceed that benchmark, shown separately as stock.
    const truth = w.rules.resources < 1
    w.issues[0] = {
      ...i,
      truth,
      ...(i.onFile
        ? { fact: `当前人均库存 ${w.rules.resources} 份，${truth ? '不足' : '足够'}保障每人一份。` }
        : {}),
    }
  }
}
function seedMessages(w: Society) {
  const { firstSpeaker: author, scenario } = w.config
  const { claim } = w.issues[0]
  const audience =
    w.config.audience === 'neighbors' ? [author, ...w.people[author].contacts.map((c) => c.id)] : all(w)
  if (scenario === 'babel') {
    for (const zone of ['东区', '西区']) {
      const group = w.people.filter((p) => p.neighborhood === zone).map((p) => p.id)
      const east = zone === '东区'
      if (group.length)
        announce(
          w,
          group[0],
          0,
          east ? 1 : -1,
          east ? '公告上的“开放”大概是直接进去吧。' : '说开放，我理解是能预约了。',
          group,
          0.52,
        )
    }
  } else if (scenario === 'witness') {
    const voices = audience.filter((id) => id !== author).slice(0, 3)
    for (const id of voices) announce(w, id, 0, 1, '听说' + claim + '。', audience, 0.86)
    official(w, 0, [author], 'check')
  } else if (scenario === 'party') {
    announce(w, author, 0, -1, '有谁想组团？报名表还是空的。', audience, 0.83)
  } else {
    const line = scenario === 'morning' ? '听说' + claim + '，群里好像都不去了。' : claim + '。'
    const q = scenario === 'morning' ? 0.49 : scenario === 'liar' ? 0.98 : scenario === 'ballot' ? 0.9 : 0.69
    announce(w, author, 0, 1, line, audience, q)
  }
  notifyPolicy(w, 0)
}
export function createSociety(settings: Settings = {}): Society {
  const config = setup(settings)
  const { issues, rules } = opening(config)
  const w: Society = {
    format: 'jushuo-society/2',
    config,
    tick: 0,
    commands: [],
    rules,
    issues,
    people: makeCitizens(config, issues),
    messages: [],
    reviews: [],
    events: [],
    groups: [],
    nextGroup: 1,
    timeline: [],
    pending: {},
  }
  updateFacts(w)
  seedMessages(w)
  return record(w)
}

function draft(world: Society): Society {
  return {
    ...world,
    people: world.people.map((p) => ({ ...p, inbox: [...p.inbox] })),
    issues: [...world.issues],
    messages: [...world.messages],
    reviews: [...world.reviews],
    events: [...world.events],
    pending: { ...world.pending },
  }
}
function trim(p: Citizen, capacity: number, tick: number, countVoices: boolean) {
  p.memory = p.memory.slice(-capacity)
  p.minds = p.minds.map((m) => {
    const letters = p.memory.filter((r) => r.topic === m.prompt.id)
    const { voices, sources, assumed } = weigh(letters, p.contacts, p.traits.skepticism, tick, countVoices)
    const used = letters.map((r) => r.id)
    return { ...m, sources, voices, assumed, used, sent: m.sent.filter((id) => used.includes(id)) }
  })
  p.penalties = p.penalties.filter((id) => p.memory.some((m) => m.id === id))
}
export function apply(world: Society, mode: Mode, input: Operation) {
  const op = authorized(world, mode, input)
  const w = draft(world)
  const tick = w.tick
  w.commands = world.commands.concat({ tick, op })
  function note(text: string, topic?: number) {
    w.events.push({ tick, kind: '干预', text, ...(topic === undefined ? {} : { topic }) })
  }
  if (op.type === 'move') {
    w.pending[op.actor] = op.move
  } else if (op.type === 'rules') {
    const before = w.rules
    w.rules = policy(op.patch, before)
    if (w.rules.capacity < before.capacity || w.rules.countVoices !== before.countVoices)
      for (const p of w.people) trim(p, w.rules.capacity, tick, w.rules.countVoices)
    updateFacts(w)
    const labels = {
      peerEvidence: '群体预期依据',
      pressure: '社会压力',
      sharing: '分享倾向',
      checking: '自主查证倾向',
      mutation: '改写倾向',
      resources: '人均物资',
      capacity: '记忆容量',
      open: '信息公开',
      institution: '核验机构',
      countVoices: '按转述人计数',
    }
    note(
      Object.entries(op.patch)
        .map(
          ([k, v]) =>
            labels[k as keyof typeof labels] +
            '调整为' +
            (typeof v === 'string' ? signalLabels[v] : v === true ? '开启' : v === false ? '关闭' : v),
        )
        .join('，'),
    )
    for (const i of w.issues) {
      if (
        w.rules.open &&
        (!before.open || (i.mechanism === 'commons' && w.rules.resources !== before.resources))
      )
        notifyPolicy(w, i.id, 'public')
      if (w.rules.institution && !before.institution) notifyPolicy(w, i.id, 'agency')
    }
  } else if (op.type === 'erase') erase(w, op.topic)
  else if (op.type === 'publish') {
    official(w, op.topic, all(w), 'public')
    note('向全体公开一次原始记录', op.topic)
  } else {
    const topic = op.type === 'introduce' ? w.issues.length : op.topic
    if (op.type === 'introduce') {
      const issue = {
        ...op.issue,
        id: topic,
        opened: tick,
        onFile: true,
        erased: null,
        mechanism: 'coordination' as const,
      }
      w.issues.push(issue)
      // A private subject has only a neutral slot in the external matrix.
      // Delivery installs its prompt locally. Unaware actors never see it.
      for (const p of w.people) p.minds = p.minds.concat(newMind({ ...issue, claim: '', yes: '', no: '' }, p))
    }
    const who = w.people[op.from]
    const audience =
      op.audience === 'all' ? all(w) : [who.id, ...who.contacts.filter((c) => !c.excluded).map((c) => c.id)]
    const line = op.type === 'introduce' ? (op.side === 1 ? '' : '我不相信，') + op.issue.claim : op.text
    announce(w, op.from, topic, op.side, line, audience)
    if (op.type === 'introduce') notifyPolicy(w, topic)
    note(`${who.name} 向 ${audience.length} 人发出${op.type === 'introduce' ? '新议题' : '新说法'}`, topic)
  }
  return record(w)
}

export function step(world: Society) {
  if (world.tick >= world.config.duration) throw new Error('本轮已结束')
  const w = draft(world)
  const tick = ++w.tick
  const outbox: { from: number; speech: Speech }[] = []
  const requests: { from: number; topic: number; message: number | null }[] = []
  // No actor may see another actor's work-in-progress, even when the latter
  // has a smaller array index. Queue all messages until every decision finishes.
  for (const p of w.people) {
    const id = p.id
    const { inbox, beliefs } = viewOf(p, w.rules, tick, localSeed(w.config.seed, id, 0, tick))
    const result = decide(inbox, beliefs)
    const move = world.pending[id]
    let speech = result.speak
    let checks: { topic: number; message: number | null }[] = result.checks
    if (move) {
      const manual = enact(residentView(world, id), move)
      if (move.talk !== 'auto') {
        speech = manual.speak
        checks = manual.checks
        for (const m of result.minds) {
          const prev = p.minds[m.prompt.id]
          m.sent = prev.sent.filter((old) => m.used.includes(old))
          m.lastCheck = prev.lastCheck
        }
      }
      const mind = result.minds.find((m) => m.prompt.id === move.topic)!
      if (move.act !== undefined) {
        mind.act = move.act
        mind.reason =
          (move.talk === 'auto' ? '本次指定行动为' : '由玩家选择') +
          (move.act ? mind.prompt.yes : mind.prompt.no)
      }
      if (move.talk === 'check' && checks.length) mind.lastCheck = tick
      if (
        move.message !== undefined &&
        speech.length &&
        mind.used.includes(move.message) &&
        !mind.sent.includes(move.message)
      )
        mind.sent.push(move.message)
      w.events.push({ kind: '居民行动', actor: id, tick, text: manual.text, topic: move.topic })
    }
    const { events, ...relations } = adapt(inbox, beliefs, result)
    const minds = p.minds.slice()
    for (const m of result.minds) minds[m.prompt.id] = m
    Object.assign(p, relations, { inbox: [], memory: result.memory, minds, mood: result.mood })
    w.reviews.push(...result.reviews)
    w.events.push(...events)
    for (const s of speech) outbox.push({ from: id, speech: s })
    for (const check of checks) requests.push({ from: id, ...check })
  }
  w.pending = {}
  const { groups, nextGroup, events } = organize(w.people, w.groups, w.nextGroup, tick)
  w.groups = groups
  w.nextGroup = nextGroup
  w.events.push(...events)
  for (const p of w.people) {
    const group = groups.find((g) => g.members.includes(p.id))
    p.organization = group?.id ?? null
    p.roster = group ? [...group.members] : []
    p.barred = group ? [...group.barred] : []
    p.signals = p.contacts
      .filter((c) => !c.excluded)
      .flatMap((c) =>
        w.people[c.id].minds
          .filter((m) => m.heard && p.minds[m.prompt.id].heard)
          .map((m) => ({
            from: c.id,
            topic: m.prompt.id,
            act: m.act,
            term: m.term === null ? null : Number(m.act),
          })),
      )
  }
  updateFacts(w)
  for (const { from, speech } of outbox) transmit(w, from, speech)
  if (w.config.scenario === 'erasure' && tick === 3 && w.issues[0].onFile) erase(w, 0)
  for (const { from, topic, message } of requests) {
    official(w, topic, [from], 'check', message)
    w.events.push({
      tick,
      kind: '查证',
      actor: from,
      topic,
      text: w.issues[topic].onFile ? '取得核验回执' : '未找到原始记录',
    })
  }
  for (const issue of w.issues) {
    const since = tick - issue.opened
    if (since % 3 === 0) notifyPolicy(w, issue.id)
    else if (w.rules.open && issue.mechanism === 'join') notifyPolicy(w, issue.id, 'public')
  }
  return record(w)
}

export function advance(world: Society, until = world.config.duration) {
  inRange(until, world.tick, world.config.duration)
  let w = world
  while (w.tick < until) w = step(w)
  return w
}
