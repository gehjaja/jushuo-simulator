import { inRange } from '../core/world.ts'
import { requireText } from '../core/slots.ts'
import { viewOf } from './cognition.ts'
import { keysOf, issueInput, policy } from './scenarios.ts'
import type { Check, Mode, Operation, PlayerMove, Society, Speech } from './types.ts'

// The UI renders the resident panel using only this projection. No global
// context, routing graph, other characters' states or control objects survive it.
export function residentView(w: Society, id: number) {
  const self = w.people[inRange(id, 0, w.people.length - 1)]
  const { beliefs: b, inbox } = viewOf(self, w.rules, w.tick, 0)
  const association = w.groups.find((g) => g.id === self.organization && g.members.includes(id))
  const organization = association
    ? {
        name: association.name,
        leader: w.people[association.leader].name,
        members: association.members.map((i) => w.people[i].name),
        barred: association.barred.map((i) => w.people[i].name),
      }
    : null
  return {
    id,
    tick: w.tick,
    duration: w.config.duration,
    name: self.name,
    role: self.role,
    interest: b.interest,
    neighborhood: b.neighborhood,
    traits: b.traits,
    mood: b.mood,
    capacity: b.rules.capacity,
    organization,
    memory: b.memory,
    contacts: b.contacts,
    minds: b.minds,
    signals: b.signals,
    inbox,
    pending: w.pending[id] ? { ...w.pending[id] } : null,
    diary: w.events
      .filter((e) => e.kind === '居民行动' && e.actor === id)
      .map(({ tick, text }) => ({ tick, text })),
  }
}
export type PrivateView = ReturnType<typeof residentView>

function side(n: unknown): 1 | -1 {
  if (n !== 1 && n !== -1) throw new Error('请选择支持或反对')
  return n
}
function validMove(w: Society, id: number, m: PlayerMove): PlayerMove {
  if (w.pending[id]) throw new Error('本步已经做出选择')
  const { act, talk } = m
  if (act !== undefined && typeof act !== 'boolean') throw new Error('行动参数无效')
  const topic = m.topic
  if (!Number.isInteger(topic) || !w.people[id].minds[topic]?.prompt.claim)
    throw new Error('只能操作自己听说过的议题')
  const base = ['topic', 'act', 'talk']
  const body = { topic, ...(act === undefined ? {} : { act }) }
  if (talk === 'silent' || talk === 'auto') {
    keysOf(m, base)
    return { ...body, talk }
  }
  const self = w.people[id]
  const item = [...self.inbox, ...self.memory].find(
    (l) => l.topic === topic && l.id === m.message && l.side !== 0,
  )
  if (talk === 'check') {
    keysOf(m, [...base, 'message', 'transfer'])
    if (m.message !== undefined && !item) throw new Error('只能查证本人收到的消息')
    const { transfer } = m
    if (transfer !== undefined && transfer !== 'private' && transfer !== 'oral')
      throw new Error('未知的回执转述方式')
    return { ...body, talk, ...(item ? { message: item.id } : {}), ...(transfer ? { transfer } : {}) }
  }
  const contact = self.contacts.find((c) => c.id === m.to && !c.excluded)
  if (!contact) throw new Error('请选择自己的可联系对象')
  const to = contact.id
  if (talk === 'assert') {
    keysOf(m, [...base, 'to', 'side', 'text'])
    return { ...body, talk, to, side: side(m.side), text: requireText(m.text, 160).trim() }
  }
  keysOf(m, [...base, 'to', 'message'])
  if (!item || !['relay', 'challenge'].includes(talk)) throw new Error('只能引用自己听过且还记得的说法')
  if (item.transfer === 'private') throw new Error('这张回执仅本人可见，不能引用转发')
  if (item.hop >= 9) throw new Error('这条消息已达转述上限')
  return { ...body, talk, to, message: item.id }
}
export function authorized(w: Society, mode: Mode, op: Operation): Operation {
  if (w.tick >= w.config.duration) throw new Error('本轮已结束，请回溯后继续')
  if (w.commands.length >= 256) throw new Error('每个存档最多支持 256 条操作')
  if (op.type === 'move') {
    keysOf(op, ['type', 'actor', 'move'])
    if (mode.role !== 'resident' || mode.id !== op.actor) throw new Error('只有居民本人可以操作')
    const actor = inRange(op.actor, 0, w.people.length - 1)
    return { type: 'move', actor, move: validMove(w, actor, op.move) }
  }
  if (mode.role !== 'god') throw new Error('仅神明模式可干预世界')
  switch (op.type) {
    case 'rules': {
      keysOf(op, ['type', 'patch'])
      const checked = policy(op.patch, w.rules)
      const patch = Object.fromEntries(Object.entries(checked).filter(([k]) => Object.hasOwn(op.patch, k)))
      if (!Object.keys(patch).length) throw new Error('请选择一项规则')
      return { type: 'rules', patch }
    }
    case 'speak':
    case 'introduce': {
      const from = inRange(op.from, 0, w.people.length - 1)
      const audience = op.audience
      if (audience !== 'neighbors' && audience !== 'all') throw new Error('未知的听众范围')
      const shared = { from, side: side(op.side), audience }
      const base = ['type', 'from', 'side', 'audience']
      if (op.type === 'speak') {
        keysOf(op, [...base, 'topic', 'text'])
        return {
          ...shared,
          type: 'speak',
          topic: inRange(op.topic, 0, w.issues.length - 1),
          text: requireText(op.text, 160).trim(),
        }
      }
      keysOf(op, [...base, 'issue'])
      if (w.issues.length >= 6) throw new Error('一个世界最多同时研究六个议题')
      keysOf(op.issue, ['yes', 'no', 'claim', 'fact', 'truth'])
      return { ...shared, type: 'introduce', issue: issueInput(op.issue) }
    }
    case 'erase':
    case 'publish': {
      keysOf(op, ['type', 'topic'])
      const topic = inRange(op.topic, 0, w.issues.length - 1)
      if (!w.issues[topic].onFile) throw new Error('原始记录已经删除')
      return { type: op.type, topic }
    }
    default:
      throw new Error('未知操作')
  }
}

// Only an explicit communication choice replaces the automatic response.
// References were checked against this person's own memory and inbox.
export function enact(view: PrivateView, m: PlayerMove) {
  const { topic, talk } = m
  const speak: Speech[] = []
  const checks: Check[] = []
  let text = '保持沉默'
  const parent = [...view.inbox, ...view.memory].find((r) => r.id === m.message)
  if (m.message !== undefined && !parent) {
    text = '原消息已遗忘，取消本次交流'
  } else if (talk === 'auto') {
    text = '保留自主交流'
  } else if (talk === 'check') {
    checks.push({ topic, message: m.message ?? null, ...(m.transfer ? { transfer: m.transfer } : {}) })
    text =
      '申请查阅记录' +
      (m.transfer === 'private' ? '（仅本人看）' : m.transfer === 'oral' ? '（只能口述）' : '')
  } else if (talk !== 'silent') {
    const to = [m.to!]
    const contact = view.contacts.find((c) => c.id === m.to)!
    if (talk === 'assert') {
      speak.push({
        topic,
        parent: null,
        kind: 'claim',
        side: m.side!,
        to,
        text: m.text!,
        quality: 0.72,
        change: '居民陈述',
        cite: true,
      })
      text = `向${contact.name}陈述“${m.text}”`
    } else if (parent) {
      const challenge = talk === 'challenge'
      speak.push({
        topic,
        parent: parent.id,
        kind: challenge ? 'challenge' : 'share',
        side: challenge ? 0 : parent.side,
        to,
        text: challenge ? '请问这条消息有证据吗？' : parent.text,
        quality: challenge ? 0.45 : parent.quality,
        change: challenge ? '居民质疑' : '居民转述',
        cite: true,
      })
      text = `向${contact.name}${challenge ? '提出质疑' : '转述消息'}`
    }
  }
  if (m.act !== undefined) {
    const { yes, no } = view.minds.find((m) => m.prompt.id === topic)!.prompt
    text += '，选择' + (m.act ? yes : no)
  }
  return { speak, checks, text }
}
