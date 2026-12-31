import { advance, createSociety } from '../../society/engine.ts'
import { book, replay, restore } from '../../society/snapshot.ts'
import { localOpening, sceneIds } from '../../society/scenarios.ts'
import {
  defaultInquiry,
  exampleInquiry,
  validateView,
  type InquiryView,
} from '../../society/inquiry-record.ts'
import { launch, plans, progress, type Comparison, type Plan } from '../../society/parallel.ts'
import type { Book, Mode, Scene, Society } from '../../society/types.ts'

export const sessionKey = 'jushuo:human-lab:2'
type Cursor = { topic: number; person: number; tick: number }
export type Saved = Cursor & { data: Book; inquiry?: InquiryView; comparison?: string }
export type Session = Cursor & { full: Society; past: Saved[] }
export type Visit = { source: Saved; lane: string } & ({ comparison: string } | { inquiry: InquiryView })

const valid = (n: number, high: number) => Number.isInteger(n) && n >= 0 && n <= high
export function remember(s: Session): Saved {
  return { tick: s.tick, person: s.person, topic: s.topic, data: book(s.full) }
}

export function recall(x: Saved, past: Saved[]): Session {
  const full = restore(JSON.stringify(x.data))
  if (
    !valid(x.tick, full.tick) ||
    !valid(x.person, full.people.length - 1) ||
    !valid(x.topic, full.issues.length - 1)
  )
    throw new Error('存档位置有误')
  return { full, tick: x.tick, person: x.person, topic: x.topic, past }
}

export function archive(s: Session, review?: { inquiry: InquiryView } | { comparison: string }) {
  const item = { ...remember(s), ...review }
  const code = (x: Saved) => JSON.stringify([x.data, x.inquiry, x.comparison])
  const target = code(item)
  return [item, ...s.past.filter((x) => code(x) !== target)].slice(0, 10)
}

export function fresh(full: Society, past: Saved[] = []): Session {
  return { full, tick: full.tick, person: full.config.firstSpeaker, topic: full.issues.length - 1, past }
}

// Only validate the fields shown in the archive list here. Opening an entry
// still verifies its entire replay, without replaying 10 worlds on every boot.
function readable(item: Saved) {
  const config = item?.data?.config
  return (
    item?.data?.format === 'jushuo-society/2' &&
    sceneIds.includes(config?.scenario) &&
    valid(config.population, 60) &&
    valid(config.seed, 4294967295) &&
    valid(item.tick, 48)
  )
}

export function storeSession(
  s: Session,
  mode: Mode,
  visit?: Visit,
  comparison?: Comparison,
  preserve = false,
  inquiry?: InquiryView,
) {
  const payload = JSON.stringify({
    current: remember(s),
    visit,
    past: s.past,
    ...(inquiry && mode.role !== 'resident' ? { inquiry } : {}),
    ...(comparison && mode.role !== 'resident'
      ? {
          comparison: {
            plan: comparison.plan,
            fork: comparison.fork,
            tick: comparison.lanes[0].world.tick,
          },
        }
      : {}),
    ...(mode.role === 'resident' ? { actor: mode.id } : {}),
  })
  if (preserve) {
    const previous = localStorage.getItem(sessionKey)
    if (previous !== null) localStorage.setItem(sessionKey + ':backup:' + Date.now(), previous)
  }
  localStorage.setItem(sessionKey, payload)
}

export function openSession() {
  let raw: string | null
  try {
    raw = localStorage.getItem(sessionKey)
  } catch {
    return { ...readSession(null), storageBlocked: true, warning: '浏览器未开放本机存储。' }
  }
  return { ...readSession(raw), storageBlocked: false }
}

function readSession(raw: string | null): {
  s: Session
  warning: string
  role: Mode
  visit?: Visit
  comparison?: Comparison
  inquiry?: InquiryView
} {
  const p = new URLSearchParams(location.search)
  const linked = p.get('society') as Scene
  const resident = p.get('resident')
  const queryInquiry = p.get('inquiry')
  const plan = p.get('compare') as Plan | null
  const observer = { role: 'observer' } as const
  let warning = ''
  let past: Saved[] = []
  try {
    if (raw) {
      const file = JSON.parse(raw)
      past = Array.isArray(file.past) ? file.past.filter(readable).slice(0, 10) : []
      if (!Array.isArray(file.past) || past.length !== file.past.length)
        warning = '部分历史存档无法读取，已保留可用记录。'
      const s = recall(file.current, past)
      if (!linked && resident === null && !plan && queryInquiry === null) {
        const role: Mode = valid(file.actor, s.full.people.length - 1)
          ? { role: 'resident', id: file.actor }
          : observer
        if (role.role === 'observer' && file.inquiry && !file.visit) {
          try {
            return { s, warning, role, inquiry: validateView(visible(s), file.inquiry) }
          } catch {
            return { s, warning: '查证位置无法恢复，已保留原世界。', role }
          }
        }
        if (role.role === 'observer' && file.comparison && !file.visit) {
          try {
            const { fork, plan, tick } = file.comparison
            const original = visible(s)
            const min = original.issues[Math.min(s.topic, original.issues.length - 1)].opened
            if (fork < min) throw new Error()
            return { s, warning, role, comparison: progress(launch(original, fork, plan), tick) }
          } catch {
            return { s, warning: '对照位置无法恢复，已保留原世界。', role }
          }
        }
        return {
          s,
          warning,
          role,
          ...(file.visit &&
          (typeof file.visit.comparison === 'string' || file.visit.inquiry) &&
          typeof file.visit.lane === 'string'
            ? { visit: file.visit }
            : {}),
        }
      }
      past = archive(s, file.inquiry ? { inquiry: file.inquiry } : undefined)
    }
  } catch {
    warning = '本机记录无法恢复，已载入示例。可通过实验存档导入备份。'
  }
  if (resident === null && queryInquiry === 'example') {
    const { start, view } = exampleInquiry()
    return { s: { ...fresh(start, past), person: view.actor }, warning, role: observer, inquiry: view }
  }
  const scenario = sceneIds.includes(linked) ? linked : 'morning'
  const seed = p.get('seed')
  const n = seed !== null && /^\d+$/.test(seed) && valid(+seed, 4294967295) ? +seed : 42
  const at = p.get('t')
  const tick =
    at !== null && /^\d+$/.test(at) && valid(+at, 12)
      ? +at
      : scenario === 'morning' && resident === null
        ? 5
        : 0
  const local = localOpening(scenario) && p.get('audience') === 'neighbors'
  const checking = p.get('checking')
  const world = advance(
    createSociety({
      scenario,
      seed: n,
      ...(local ? { audience: 'neighbors' } : {}),
      ...(checking !== null && /^(0(\.\d+)?|1(\.0+)?)$/.test(checking)
        ? { rules: { checking: +checking } }
        : {}),
    }),
    tick,
  )
  const s = fresh(world, past)
  if (resident !== null) {
    const id = valid(+resident, world.people.length - 1) ? +resident : 0
    return { s: { ...s, person: id }, warning, role: { role: 'resident', id } }
  }
  if (scenario === 'morning') {
    const distance = ([x, y]: number[]) => Math.hypot(x - 50, y - 50)
    const example = world.people
      .filter((p) => p.minds[0].act && p.minds[0].belief < 0.5)
      .sort((a, b) => distance(a.position) - distance(b.position))[0]
    if (example) s.person = example.id
  }
  if (queryInquiry !== null && /^\d+$/.test(queryInquiry) && valid(+queryInquiry, world.people.length - 1))
    return {
      s: { ...s, person: +queryInquiry },
      warning,
      role: observer,
      inquiry: defaultInquiry(world, +queryInquiry, 0),
    }
  if (plan && Object.hasOwn(plans, plan))
    return { s, warning, role: observer, comparison: progress(launch(world, 0, plan)) }
  return { s, warning, role: observer }
}
export function visible(s: Session) {
  return s.tick === s.full.tick ? s.full : replay(book(s.full), s.tick)
}
export function seek(s: Session, tick: number): Session {
  const full = tick > s.full.tick ? advance(s.full, tick) : s.full
  return { ...s, full, tick }
}
export function amend(s: Session, world: Society): Session {
  const newTopic = world.issues.length > visible(s).issues.length
  const topic = newTopic ? world.issues.length - 1 : Math.min(s.topic, world.issues.length - 1)
  return { ...s, full: world, tick: world.tick, topic, past: s.tick < s.full.tick ? archive(s) : s.past }
}
