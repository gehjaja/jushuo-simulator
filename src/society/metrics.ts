import { round } from '../core/random.ts'
import type { Frame, Society } from './types.ts'

export function current(w: Society, topic = 0) {
  const state = w.timeline.findLast((f) => f.topic === topic)
  if (!state) throw new Error('找不到该议题')
  return state
}
const mean = (values: number[]) => round(values.reduce((s, n) => s + n, 0) / (values.length || 1))
export function countFrame(w: Society, topic: number): Frame {
  const { tick } = w
  const { truth, opened } = w.issues[topic]
  const resolved = tick > opened
  const minds = w.people.map((p) => p.minds[topic])
  const people = minds.map(({ belief, expectation, act, heard }) => ({
    belief,
    expectation,
    act,
    known: heard > 0,
  }))
  const affirm = people.filter((p) => p.belief > 0.5).length
  const acting = people.filter((p) => p.act).length
  const edges = w.people.flatMap((p) => p.contacts)
  const nominations = new Map<number, number>()
  for (const p of w.people)
    if (p.delegate !== null) nominations.set(p.delegate, 1 + (nominations.get(p.delegate) ?? 0))
  const leaders = [...nominations]
    .map(([id, votes]) => ({ id, votes }))
    .sort((a, b) => b.votes - a.votes || a.id - b.id)
  const messages = w.messages.filter((m) => m.topic === topic && m.side !== 0)
  const meanings = (zone: string) =>
    w.people.filter((p) => p.neighborhood === zone).map((p) => p.minds[topic].term ?? 0.5)
  const east = meanings('东区'),
    west = meanings('西区')
  return {
    tick,
    topic,
    truth,
    people,
    know: people.filter((p) => p.known).length,
    affirm,
    acting,
    doubtingAction: people.filter((p) => p.act && p.belief < 0.5 && p.known).length,
    falseAction: resolved ? people.filter((p) => p.known && p.act !== truth).length : 0,
    belief: mean(people.map((p) => p.belief)),
    expectation: mean(people.map((p) => p.expectation)),
    wrongMajority: people.filter((p) => {
      const amongOthers = affirm - Number(p.belief > 0.5) > (people.length - 1) / 2
      return p.expectation !== 0.5 && p.expectation > 0.5 !== amongOthers
    }).length,
    forgotten: minds.reduce((s, m) => s + (m.heard - m.used.length), 0),
    meanTrust: mean(edges.map((c) => c.trust)),
    leaders,
    alliances: edges.filter((c) => c.allied).length,
    excluded: edges.filter((c) => c.excluded).length,
    groupExclusions: w.groups.reduce((total, g) => total + g.barred.length, 0),
    groups: w.groups.length,
    conflicts: edges.filter((c) => c.kind === '敌对').length,
    receipts: messages.reduce((s, m) => s + m.to.length, 0),
    origins: new Set(messages.filter((m) => m.origin !== null).map((m) => m.origin)).size,
    controversy: w.reviews.filter(
      (r) => ['质疑', '证伪'].includes(r.reaction) && w.messages[r.message].topic === topic,
    ).length,
    meaningGap: east.length && west.length ? round(Math.abs(mean(east) - mean(west))) : 0,
    stock: round(w.rules.resources * people.length - (resolved ? people.length + acting : 0)),
    quorum: Math.ceil(people.length * 0.3),
  }
}

export function record(w: Society) {
  const frames = w.issues.map((i) => countFrame(w, i.id))
  w.timeline = w.timeline.filter((f) => f.tick !== w.tick).concat(frames)
  return w
}

export function tally(w: Society, topic = 0) {
  const f = current(w, topic)
  const votes = f.tick > w.issues[topic].opened ? f.people.flatMap((p, id) => (p.act ? [] : [id])) : []
  const red = votes.filter((id) => id % 2 === 0).length
  const blue = votes.length - red
  const margin = Math.abs(red - blue)
  return { red, blue, margin, pivotal: f.acting > 0 && margin <= 1 }
}
export function outcome(w: Society, topic = 0) {
  const f = current(w, topic)
  const line = describeOutcome(w, topic)
  const unknown = w.people.length - f.know
  return unknown && f.tick > w.issues[topic].opened ? line + `，${unknown} 人尚未知晓` : line
}
function describeOutcome(w: Society, topic: number) {
  const f = current(w, topic)
  const issue = w.issues[topic]
  if (f.tick === issue.opened) return '等待居民作出首次选择'
  if (issue.mechanism === 'vote') {
    const { red, blue, pivotal } = tally(w, topic)
    return `红方 ${red} 票，蓝方 ${blue} 票，${pivotal ? '多一票就可能改变结果' : '本轮没有一票之差的悬念'}`
  }
  if (issue.mechanism === 'join')
    return `${f.acting} 人报名，满 ${f.quorum} 人成团，${f.acting >= f.quorum ? '已成团' : '尚未成团'}`
  if (issue.mechanism === 'meaning')
    return `两区对“开放”的平均解释相差 ${Math.round(f.meaningGap * 100)} 个百分点`
  if (issue.mechanism === 'commons')
    return `本轮${f.stock >= 0 ? '剩余' : '短缺'} ${Math.abs(f.stock)} 份，${f.conflicts} 条敌对关系`
  if (topic === 0)
    switch (w.config.scenario) {
      case 'liar': {
        const edges = w.people.flatMap((p) => p.contacts.filter((c) => c.id === w.config.firstSpeaker))
        const trust = mean(edges.map((c) => c.trust))
        return `发言人的平均受信任度从 99% 变为 ${Math.round(100 * trust)}%`
      }
      case 'witness':
        return `${w.people.filter((p) => p.memory.some((m) => m.topic === 0 && m.signed)).length} 人还记得可核验的排班记录`
      case 'erasure':
        return issue.onFile
          ? '原始档案仍在，预定第 3 步删除'
          : `删除后又有 ${w.messages.filter((m) => m.topic === 0 && m.tick > issue.erased! && m.parent !== null && m.side !== 0).length} 次转述`
    }
  return f.acting
    ? `${f.acting} 人选择“${issue.yes}”，其中 ${f.doubtingAction} 人私下不信这一说法`
    : `${f.know} 人选择“${issue.no}”`
}
