// Independently reconstruct the two studies with public resident operations.
// Deliberately do not call runInquiry, measure, receiptAt, paired or any UI code.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { book, restore } from '../src/society/snapshot.ts'
import type { PlayerMove, Society, Policy } from '../src/society/types.ts'

const {
  values: { out, quick, sensitivity },
} = parseArgs({
  options: {
    out: { type: 'string' },
    quick: { type: 'boolean', default: false },
    sensitivity: { type: 'boolean', default: false },
  },
})
const folder = out ?? 'results/inquiry' + (sensitivity ? '-sensitivity' : '') + (quick ? '-quick' : '')
const text = (key: string) => readFileSync(join(folder, key), 'utf8')
const summary = JSON.parse(text('summary.json'))
const count = quick ? 5 : 1000
const labels = ['A', 'B', 'C', 'D'] as const
type Key = (typeof labels)[number]
const pairs = labels.flatMap((key, i) => labels.slice(i + 1).map((other) => [key, other] as const))
const treatments: Record<Key, PlayerMove> = {
  A: { topic: 0, talk: 'silent' },
  B: { topic: 0, talk: 'check', transfer: 'private' },
  C: { topic: 0, talk: 'check', transfer: 'oral' },
  D: { topic: 0, talk: 'check' },
}
type Row = Record<string, number>
const range = (first: number, n: number) => Array.from({ length: n }, (_, i) => first + i)
const cohort = (seed: number, checking = 0) =>
  advance(
    createSociety({
      scenario: 'morning',
      seed,
      duration: 12,
      population: 30,
      density: 0.2,
      firstSpeaker: 0,
      audience: 'neighbors',
      rules: { checking },
    }),
    2,
  )
function table(key: string) {
  const [head, ...lines] = text(key + '.csv')
    .trimEnd()
    .split(/\r?\n/)
  const fields = head.split(',')
  assert.equal(new Set(fields).size, fields.length, key + ' duplicate columns')
  return lines.map((line, index) => {
    const cells = line.split(',')
    assert.equal(fields.length, cells.length, key + ' row ' + index)
    const row: Row = {}
    fields.forEach((name, i) => {
      const token = cells[i]
      if (token === '' && name.endsWith('_first')) row[name] = -1
      else {
        assert.match(token, /^-?(0|[1-9]\d*)$/, key + ' row ' + index + ' ' + name)
        row[name] = Number(token)
        assert.ok(Number.isSafeInteger(row[name]))
      }
    })
    return row
  })
}
function compareRow(row: Row, expected: Row, description: string) {
  assert.deepEqual(Object.keys(row).sort(), Object.keys(expected).sort(), description + ' columns')
  for (const key in expected) assert.equal(row[key], expected[key], description + ' ' + key)
}
function worldAt(start: Society, id: Key) {
  const pending = apply(start, { role: 'resident', id: 9 }, { type: 'move', actor: 9, move: treatments[id] })
  return advance(pending)
}
function ledger(w: Society, t: number, eligible: boolean, id: Key) {
  // An autonomous check in an ineligible world is not an experimental receipt.
  if (!eligible) return { reached: 0, held: 0, missing: 0 }
  const root = w.messages.filter((m) => m.kind === 'check' && m.tick === t + 1 && m.to.includes(9))
  assert.equal(root.length, Number(id !== 'A'))
  const family = new Set<number>()
  const reached = new Set<number>()
  for (const m of w.messages) {
    if (m !== root[0] && (m.parent === null || !family.has(m.parent))) continue
    family.add(m.id)
    if (m.side) for (const person of m.to) reached.add(person)
    if (m !== root[0]) {
      assert.notEqual(id, 'B')
      if (id === 'C') assert.equal(m.signed, false)
    }
  }
  return {
    reached: reached.size,
    held: w.people.filter((p) => p.memory.some((m) => family.has(m.id) && m.signed)).length,
    missing: Number(w.messages.some((m) => m.tick === t + 1 && m.kind === 'lost' && m.to.includes(9))),
  }
}

function verify(start: Society, row: Row, key: string) {
  const fork = start.tick,
    seed = start.config.seed
  const eligible = start.people[9].minds[0].heard > 0
  const base = eligible ? undefined : advance(start)
  const endpoints = {} as Record<Key, Society>
  const expected: Row = { seed, actor: 9, topic: 0, fork, tick: 12, eligible: Number(eligible) }
  for (const id of labels) {
    const world = base ?? worldAt(start, id)
    endpoints[id] = world
    const minds = world.people.map((p) => p.minds[0])
    const counts = {
      acting: minds.filter((m) => m.heard && m.act).length,
      known: minds.filter((m) => m.heard).length,
      doubt: minds.filter((m) => m.heard && m.act && m.belief < 0.5).length,
      ...ledger(world, fork, eligible, id),
    }
    for (const [metric, n] of Object.entries(counts)) expected[id + '_' + metric] = n
    assert.equal(world.timeline.length, 13)
    if (id !== 'A') assert.deepEqual(world.timeline[fork + 1].people, endpoints.A.timeline[fork + 1].people)
  }
  for (const [a, b] of pairs) {
    const p = endpoints[a].timeline,
      q = endpoints[b].timeline
    const col = b + '_minus_' + a
    let more = 0,
      fewer = 0,
      exposed = 0,
      extra = 0
    for (let i = 0; i < 30; i++) {
      const x = p[12].people[i],
        y = q[12].people[i]
      if (x.known !== y.known) {
        exposed++
        extra += Number(y.known && y.act) - Number(x.known && x.act)
      } else if (x.known && x.act !== y.act) {
        if (y.act) more++
        else fewer++
      }
    }
    const first = p.findIndex(
      (frame, index) =>
        index > fork &&
        frame.people.some((person, i) => {
          const other = q[index].people[i]
          return person.known && other.known && person.act !== other.act
        }),
    )
    expected[col] = expected[b + '_acting'] - expected[a + '_acting']
    expected[col + '_first'] = first
    expected[col + '_more'] = more
    expected[col + '_fewer'] = fewer
    expected[col + '_exposure'] = exposed
    expected[col + '_exposure_net'] = extra
    assert.equal(expected[col], more - fewer + extra)
  }
  compareRow(row, expected, key + ' seed ' + seed + ' fork ' + fork)
}
function stats(data: Record<string, unknown>, list: number[], total: number, description: string) {
  const n = list.length,
    sum = list.reduce((s, x) => x + s, 0)
  const mean = n ? sum / n : null
  const variance = n > 1 ? (list.reduce((s, x) => s + x * x, 0) - (sum * sum) / n) / (n - 1) : 0
  const sd = n > 1 ? Math.sqrt(Math.max(0, variance)) : null
  const width = sd === null ? null : (1.96 * sd) / Math.sqrt(n)
  const expected = {
    count: n,
    total,
    mean,
    sd,
    allMean: sum / total,
    lower: list.filter((x) => x < 0).length,
    same: list.filter((x) => !x).length,
    higher: list.filter((x) => x > 0).length,
  }
  const match = (v: unknown, target: number | null, label: string) => {
    if (target === null) assert.equal(v, null, label)
    else assert.ok(typeof v === 'number' && Math.abs(v - target) < 1e-9, description + ' ' + label)
  }
  for (const [key, value] of Object.entries(expected)) match(data[key], value, key)
  if (mean === null || width === null) assert.equal(data.interval, null)
  else {
    assert.ok(Array.isArray(data.interval) && data.interval.length === 2)
    match(data.interval[0], mean - width, 'lower bound')
    match(data.interval[1], mean + width, 'upper bound')
  }
}
function block(data: Record<string, Record<string, unknown>>, rows: Row[]) {
  const read = rows.filter((r) => r.eligible)
  for (const [a, b] of pairs)
    stats(
      data[b + '–' + a],
      read.map((row) => row[b + '_minus_' + a]),
      rows.length,
      b + '–' + a,
    )
}
function primary(data: Record<string, unknown>, rows: Row[], label: string) {
  stats(
    data,
    rows.filter((r) => r.eligible).map((row) => row.D_minus_C),
    rows.length,
    label,
  )
}

if (sensitivity) {
  const conditions: Record<string, Partial<Policy>> = {
    fixed: {},
    resume: { checking: 0.055 },
    pressure: { pressure: 0.45 },
    peers: { peerEvidence: 'none' },
    quiet: { sharing: 0 },
    natural: { checking: 0.055 },
  }
  const groups = Object.fromEntries(Object.keys(conditions).map((k) => [k, table(k)]))
  const changes = table('interaction')
  const values: number[] = []
  assert.equal(changes.length, count)
  assert.equal(summary.quick, quick)
  assert.equal(summary.first, 40000)
  assert.equal(summary.count, count)
  for (const [name, rows] of Object.entries(groups)) {
    assert.equal(rows.length, count)
    assert.deepEqual(summary.designs[name].rules, name === 'fixed' ? { checking: 0 } : conditions[name])
    assert.equal(summary.designs[name].when, ['natural', 'fixed'].includes(name) ? 'init' : 'after')
  }
  for (let i = 0; i < count; i++) {
    const seed = i + 40000
    const w = cohort(seed)
    for (const k in groups) {
      const world =
        k === 'fixed'
          ? w
          : k === 'natural'
            ? cohort(seed, 0.055)
            : apply(w, { role: 'god' }, { type: 'rules', patch: conditions[k] })
      verify(world, groups[k][i], k)
      if (k !== 'natural') assert.equal(groups[k][i].eligible, groups.fixed[i].eligible)
    }
    const a = groups.fixed[i],
      b = groups.resume[i]
    const value = b.D_minus_C - a.D_minus_C
    if (a.eligible) values.push(value)
    compareRow(
      changes[i],
      {
        seed,
        eligible: a.eligible,
        fixed_D_minus_C: a.D_minus_C,
        resume_D_minus_C: b.D_minus_C,
        interaction: value,
      },
      'interaction seed ' + seed,
    )
    assert.equal(groups.quiet[i].D_minus_C_first, -1)
    if ((i + 1) % 100 === 0) console.log('已核对', i + 1, '个种子的六种环境。')
  }
  for (const key in groups) primary(summary.results[key], groups[key], key)
  stats(summary.interaction, values, count, 'interaction')
  console.log('环境敏感性复核通过，共', count * 6, '组四分支数据。')
} else {
  const demo = cohort(1115)
  assert.deepEqual(summary.design, { actor: 9, topic: 0, config: demo.config, times: [2, 5, 8, 11], quick })
  assert.deepEqual(book(restore(text('start.json'))), book(demo))
  for (const arm of labels) {
    const w = worldAt(demo, arm)
    assert.deepEqual(book(restore(text(arm + '.json'))), book(w))
    assert.equal(summary.example.arms[arm].acting, w.people.filter((p) => p.minds[0].act).length)
  }
  for (const [key, seed, left, focus] of [
    ['inquiry', 1115, 'A', 9],
    ['reverse', 30296, 'A', 14],
    ['offset', 30746, 'C', 16],
    ['temporary', 30050, 'C', 8],
  ] as const) {
    const record = JSON.parse(text(key + '.json'))
    const start = cohort(seed)
    assert.deepEqual(record, {
      format: 'jushuo-inquiry/1',
      base: book(start),
      view: { actor: 9, topic: 0, fork: 2, tick: 12, left, right: 'D', focus },
    })
    const [header, ...lines] = text(key === 'inquiry' ? 'people.csv' : key + '.csv')
      .trimEnd()
      .split('\n')
    assert.equal(lines.length, 30)
    const cols = header.split(',')
    const sample = { left: worldAt(start, left), right: worldAt(start, 'D') }
    for (const side of ['left', 'right'] as const) {
      const w = sample[side]
      for (let i = 0; i < 30; i++) {
        const cells = lines[i].split(',')
        const m = w.people[i].minds[0]
        assert.equal(+cells[cols.indexOf('resident')], i)
        assert.equal(cells[cols.indexOf(side + '_state')], !m.heard ? 'unread' : m.act ? 'yes' : 'no')
        for (const f of ['belief', 'expectation'] as const)
          assert.equal(cells[cols.indexOf(side + '_' + f)], m.heard ? String(m[f]) : '')
      }
    }
    const steps = text(key + '-steps.csv')
      .trimEnd()
      .split('\n')
    assert.equal(steps.length, 12)
    const ever = new Set<number>()
    for (let t = 2; t <= 12; t++) {
      const x = sample.left.timeline[t].people,
        y = sample.right.timeline[t].people
      const ca = x.filter((p) => p.known && p.act).length,
        cb = y.filter((p) => p.known && p.act).length
      let more = 0,
        fewer = 0,
        exposure = 0,
        extra = 0
      x.forEach((person, id) => {
        if (person.known !== y[id].known) {
          exposure++
          extra += Number(y[id].known && y[id].act) - Number(person.known && person.act)
        } else if (person.known && person.act !== y[id].act) {
          ever.add(id)
          if (person.act) fewer++
          else more++
        }
      })
      const values = [
        seed,
        0,
        9,
        2,
        t,
        left,
        'D',
        ca,
        cb,
        cb - ca,
        more + fewer,
        ever.size,
        more,
        fewer,
        exposure,
        extra,
      ]
      assert.equal(steps[t - 1], values.join(','), key + '-steps tick ' + t)
    }
  }
  const replica = table('replication'),
    fresh = table('confirmation'),
    timing = table('timing')
  assert.deepEqual(
    replica.map((r) => r.seed),
    range(0, quick ? 5 : 100),
  )
  assert.deepEqual(
    fresh.map((r) => r.seed),
    range(30000, count),
  )
  const read = fresh.filter((r) => r.eligible)
  assert.deepEqual(
    timing.map((r) => [r.seed, r.fork]),
    read.flatMap((r) => [2, 5, 8, 11].map((t) => [r.seed, t])),
  )
  for (const row of replica) verify(cohort(row.seed), row, 'replication')
  let pos = 0
  for (const row of fresh) {
    let world = cohort(row.seed)
    verify(world, row, 'confirmation')
    if (row.eligible) {
      assert.deepEqual(timing[pos++], row)
      for (const t of [5, 8, 11]) {
        world = advance(world, t)
        verify(world, timing[pos++], 'timing')
      }
    }
    if ((row.seed + 1) % 100 === 0) console.log('已核对到种子', row.seed)
  }
  primary(summary.replication, replica, 'replication')
  primary(summary.confirmation, fresh, 'confirmation')
  block(summary.original, replica)
  block(summary.newSeeds, fresh)
  assert.deepEqual(
    summary.byTime.map((x: { fork: number }) => x.fork),
    [2, 5, 8, 11],
  )
  for (const part of summary.byTime)
    block(
      part,
      timing.filter((r) => r.fork === part.fork),
    )
  const total = (col: string) => read.reduce((s, row) => s + row['D_minus_C_' + col], 0)
  assert.deepEqual(summary.movements, {
    fewer: total('fewer'),
    more: total('more'),
    exposure: total('exposure'),
    exposureNet: total('exposure_net'),
    moreSeeds: read.filter((r) => r.D_minus_C_more).map((r) => r.seed),
    sameAfterEarlierDifference: read.filter((r) => !r.D_minus_C && r.D_minus_C_first >= 0).length,
  })
  console.log(
    '一人查证复核通过，共',
    replica.length + fresh.length + timing.length - read.length,
    '组四分支数据。',
  )
}
