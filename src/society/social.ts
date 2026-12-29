import { unit } from '../core/random.ts'
import { relationKind } from './scenarios.ts'
import type { Beliefs, decide } from './cognition.ts'
import type { Citizen, Organization, Reading, SocialEvent } from './types.ts'

// Relationship decisions use the same private projection as the cognition model.
export function adapt(inbox: Reading[], b: Beliefs, decision: ReturnType<typeof decide>) {
  const actor = b.id,
    tick = b.tick
  const events: SocialEvent[] = []
  const seen = new Set(b.penalties)
  const verified = new Map<number, { delta: number; betrayed: boolean; topic: number }>()
  const observations = [...b.memory, ...inbox]
  for (const r of decision.reviews) {
    if (r.proof === undefined || seen.has(r.message)) continue
    const m = observations.find((v) => v.id === r.message)
    if (!m || m.from < 0) continue
    seen.add(m.id)
    const betrayed = r.reaction === '证伪'
    const change = (id: number, delta: number) => {
      const prev = verified.get(id)
      verified.set(id, {
        delta: (prev?.delta ?? 0) + delta,
        betrayed: betrayed || !!prev?.betrayed,
        topic: m.topic,
      })
    }
    change(m.from, betrayed ? (m.hop === 0 ? -0.55 : -0.24) : 0.095)
    if (m.source !== null && m.source >= 0 && m.source !== m.from) change(m.source, betrayed ? -0.17 : 0.035)
  }
  const endorsements: { id: number; weight: number }[] = []
  let delegate: number | null = null
  let influence = 0.57
  const contacts = b.contacts.map((c) => {
    const note = (kind: SocialEvent['kind'], text: string, topic?: number) => {
      events.push({ kind, actor, other: c.id, tick, text, ...(topic === undefined ? {} : { topic }) })
    }
    const reports = b.signals.filter((s) => s.from === c.id)
    const alignment =
      reports.reduce(
        (n, s) => n + (s.act === decision.minds.find((m) => m.prompt.id === s.topic)!.act ? 1 : -1),
        0,
      ) / (reports.length || 1)
    const review = verified.get(c.id)
    const common = b.interest === c.interest
    const tradeoff = decision.minds.some((m) => m.prompt.mechanism === 'commons')
      ? Math.max(0, 1 - b.rules.resources) * 0.045
      : 0
    const change =
      alignment * (alignment > 0 ? 0.012 + c.affinity * 0.009 : 0.037 + tradeoff + (1 - c.affinity) * 0.039)
    const trust = unit(c.trust + change + Math.max(-0.65, Math.min(0.19, review?.delta ?? 0)))
    const kind = relationKind(trust)
    const excluded = c.excluded ? trust < 0.24 : trust < 0.14 && (alignment < 0 || !!review?.betrayed)
    const allied =
      !excluded && trust >= (c.allied ? 0.52 : 0.65) && (common || c.affinity > 0.78) && alignment >= 0
    if (review?.betrayed) note('背叛', '收到的说法已被记录证伪', review.topic)
    if (kind !== c.kind) {
      if (kind === '朋友') note('交友', '信任升至朋友区间')
      else if (kind === '敌对') note('敌对', '信任跌入敌对区间')
      else if (c.kind === '敌对') note('和解', '关系缓和')
    }
    if (c.excluded !== excluded)
      note(excluded ? '排斥' : '接纳', excluded ? '停止与对方直接通信' : '恢复直接通信')
    if (c.allied !== allied)
      note(allied ? '结盟' : '解盟', allied ? '利益接近并愿意合作' : '因分歧或失信解除合作')
    const valuation =
      trust * 0.69 + c.affinity * 0.16 + 0.09 * alignment + (allied ? 0.12 : 0) + (common ? 0.06 : 0)
    if (!excluded && !b.barred.includes(c.id) && valuation >= 0.635)
      endorsements.push({ id: c.id, weight: valuation })
    const ranking =
      trust * 0.68 +
      c.prestige * 0.16 +
      (observations.some((m) => m.from === c.id && m.side !== 0) ? 0.17 : 0) +
      0.055 * alignment
    if (!excluded && ranking > influence) {
      influence = ranking
      delegate = c.id
    }
    return { ...c, trust, kind, allied, excluded }
  })
  const endorse = endorsements
    .sort((a, b) => b.weight - a.weight || a.id - b.id)
    .slice(0, 4)
    .map((a) => a.id)
  // Only retain check IDs while the corresponding message is in personal memory.
  const penalties = decision.memory.filter((m) => seen.has(m.id)).map((m) => m.id)
  return { contacts, delegate, endorse, penalties, events }
}

function communities(people: Citizen[]) {
  const seen = new Set<number>()
  const result: number[][] = []
  for (const { id } of people) {
    if (seen.has(id)) continue
    const members: number[] = [id]
    seen.add(id)
    for (const member of members) {
      for (const other of people[member].endorse) {
        if (!seen.has(other) && people[other].endorse.includes(member)) {
          seen.add(other)
          members.push(other)
        }
      }
    }
    if (members.length >= 3) result.push(members.sort((a, b) => a - b))
  }
  return result
}
function elected(members: number[], people: Citizen[]) {
  const votes = new Map(members.map((id) => [id, 0]))
  const interests = new Map<string, number>()
  for (const id of members) {
    const { delegate, interest, endorse } = people[id]
    interests.set(interest, (interests.get(interest) ?? 0) + 1)
    if (delegate !== null && votes.has(delegate)) votes.set(delegate, votes.get(delegate)! + 10)
    for (const other of endorse) if (votes.has(other)) votes.set(other, votes.get(other)! + 1)
  }
  const leader = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
  const interest = [...interests].sort((a, b) => b[1] - a[1])[0][0]
  return { leader, interest }
}

// The world only resolves mutual nominations. An old name follows the largest
// surviving overlap of at least two members and cannot be inherited twice.
export function organize(people: Citizen[], before: Organization[], nextGroup: number, tick: number) {
  const sets = communities(people)
  const events: SocialEvent[] = []
  const links = before
    .flatMap((prev) =>
      sets.map((members, i) => ({ i, prev, size: members.filter((id) => prev.members.includes(id)).length })),
    )
    .filter((x) => x.size >= 2)
    .sort((a, b) => b.size - a.size || a.prev.id - b.prev.id || a.i - b.i)
  const used = new Set<number>()
  const matched = new Map<number, Organization>()
  for (const { prev, i } of links)
    if (!used.has(prev.id) && !matched.has(i)) {
      matched.set(i, prev)
      used.add(prev.id)
    }
  function note(kind: SocialEvent['kind'], g: Organization, text: string) {
    events.push({ kind, tick, group: g.id, actor: g.leader, text })
  }
  const groups = sets.map((members, i) => {
    const prev = matched.get(i)
    const { leader, interest } = elected(members, people)
    const id = prev?.id ?? nextGroup++
    const name = prev?.name ?? interest + '同盟 ' + id
    // An individual refusal counts as one vote. Non-contacts abstain and
    // still count towards the denominator. No private trust scores are shared.
    const refusals = new Map<number, number>()
    for (const member of members)
      for (const c of people[member].contacts)
        if (c.excluded && !members.includes(c.id)) refusals.set(c.id, (refusals.get(c.id) ?? 0) + 1)
    const barred = [...refusals]
      .filter(([, count]) => count * 2 > members.length)
      .map(([other]) => other)
      .sort((a, b) => a - b)
    const g = { id, name, members, barred, leader, interest, created: prev?.created ?? tick }
    const from = links.filter((l) => l.i === i).map((l) => l.prev)
    if (from.length > 1) note('合并', g, from.map((o) => o.name).join('、') + ' 合为 ' + name)
    else if (!prev) note('成立', g, `${members.length} 人互相推举，成立 ${name}`)
    else if (members.join(',') !== prev.members.join(','))
      note('成员变化', g, `${name} 从 ${prev.members.length} 人调整为 ${members.length} 人`)
    if (prev && prev.leader !== leader) note('换届', g, `${people[leader].name} 当选 ${name} 的新代表`)
    for (const other of new Set([...(prev?.barred ?? []), ...barred])) {
      const blocked = barred.includes(other)
      if (blocked === (prev?.barred.includes(other) ?? false)) continue
      const action = blocked ? '暂停邀请' : '可重新邀请'
      const count = refusals.get(other) ?? 0
      events.push({
        kind: blocked ? '集体排斥' : '解除排斥',
        tick,
        group: id,
        actor: leader,
        other,
        text: `${name} 有 ${count}/${members.length} 人拒绝联系，${action}${people[other].name}`,
      })
    }
    return g
  })
  for (const prev of before) {
    const children = links.filter((l) => l.prev.id === prev.id).map((l) => groups[l.i])
    if (!children.length) note('解散', prev, prev.name + ' 已失去足够的相互支持')
    if (children.length > 1) note('分裂', prev, prev.name + ' 分为 ' + children.map((g) => g.name).join('、'))
  }
  return { groups, nextGroup, events }
}
