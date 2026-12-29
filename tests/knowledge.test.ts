import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, inject, advance } from '../src/core/engine.ts'
import { project } from '../src/core/isolation.ts'
import { changeRules } from '../src/core/engine.ts'
import { planAudience, rosters, knows } from '../src/core/knowledge.ts'
import { fork, restore, replay, serialize } from '../src/core/snapshot.ts'
import { pairedExperiment } from '../src/core/experiment.ts'
import {
  exampleAgenda,
  conditions,
  parseScenario,
  portableScenario,
  scenarioFile,
} from '../src/conditions.ts'
import { differences } from '../src/core/metrics.ts'
import type { Config, Resident } from '../src/core/types.ts'

const agenda = exampleAgenda()
const strip = (residents: Resident[]) => residents.map(({ agenda, ...resident }) => resident)
test('nested balanced samples leave the population, edges and first activity cohort fixed', () => {
  for (const seed of [0, 1, 80, 99, 1099, 4294967295]) {
    const full = createWorld({ agenda, seed })
    const none = createWorld({ seed })
    const previous: number[][] = agenda.map(() => [])
    for (const coverage of [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]) {
      const common = createWorld({ agenda, seed, knowledge: { mode: 'bundle', coverage } })
      const split = createWorld({ agenda, seed, knowledge: { mode: 'independent', coverage } })
      const a = rosters(common),
        b = rosters(split)
      assert.deepEqual(a[0], b[0])
      assert.ok(a.every((ids) => ids.join() === a[0].join()))
      assert.deepEqual(b, planAudience(split.config))
      for (const [i, ids] of b.entries()) {
        assert.equal(new Set(ids).size, Math.round(coverage * 30))
        assert.ok(previous[i].every((id) => ids.includes(id)))
        previous[i] = ids
      }
      assert.deepEqual(strip(split.residents), none.residents)
      assert.deepEqual(strip(common.residents), none.residents)
      if (coverage === 0) assert.deepEqual(split.residents, none.residents)
      if (coverage === 1) assert.deepEqual(split.residents, full.residents)
      if (coverage === 0.5) assert.notDeepEqual(a[1], b[1])
    }
  }
})

test('manual schedules are copied per resident, absent from unrelated inboxes and fully checked', () => {
  const matrix = [[0, 1], [1], [], [3]]
  const w = inject(
    createWorld({ agenda, population: 5, knowledge: { mode: 'manual', audiences: matrix } }),
    '今晚八点发生停电',
    3,
  )
  matrix[1].push(3)
  const view = project([w.messages[0]], w.residents[3], undefined, w.rules, 17)
  assert.deepEqual(
    w.residents.map((r) => r.agenda?.length ?? 0),
    [1, 2, 0, 1, 0],
  )
  assert.ok(knows(w.residents[3], agenda[3]))
  assert.ok(!knows(w.residents[3], agenda[0]))
  assert.notEqual(w.residents[0].agenda![0], w.residents[1].agenda![0])
  assert.deepEqual(view.beliefs.agenda, [agenda[3]])
  assert.doesNotMatch(JSON.stringify(view), /夜跑|足球训练|audiences|coverage|knowledge|agendaId/)
  assert.ok(Object.isFrozen(view.beliefs.agenda![0]))
  const unsafe: unknown[] = [
    {},
    null,
    { mode: 'bundle', coverage: 1.1 },
    { mode: 'bundle', coverage: -0.1 },
    { mode: 'independent', coverage: NaN },
    { mode: 'bundle', coverage: 0.5, extra: 1 },
    { mode: 'manual', audiences: [[], [0, 0], [], []] },
    { mode: 'manual', audiences: [] },
    { mode: 'manual', audiences: [[], [30], [], []] },
    { mode: 'manual', audiences: [[0.4], [], [], []] },
  ]
  for (const knowledge of unsafe) assert.throws(() => createWorld({ agenda, knowledge } as Config))
  assert.throws(() => createWorld({ knowledge: { mode: 'bundle', coverage: 0.5 } }))
})

test('raw parsing may only use time and venue hints that the source actually knows', () => {
  const item = { time: '雨季首日', venue: '南港西岸', organizer: '航运社', activity: '采风' }
  const world = createWorld({ agenda: [item], knowledge: { mode: 'manual', audiences: [[1]] } })
  const text = '雨季首日例行维护，仅关闭南港西岸两小时'
  const visible = inject(world, text, 1),
    hidden = inject(world, text, 0)
  assert.equal(hidden.topics[0].time, '未说明')
  assert.equal(hidden.topics[0].location, '未说明')
  assert.equal(visible.topics[0].time, item.time)
  assert.equal(visible.topics[0].location, item.venue)
  assert.deepEqual(hidden.topics, inject(createWorld(), text).topics)
})

test('knowledge configuration survives snapshots, histories, arbitrary forks, and scene files', () => {
  const scenario = conditions()[1].spec
  const spec = { ...scenario, config: { agenda, knowledge: { mode: 'independent' as const, coverage: 0.5 } } }
  const pair = pairedExperiment(spec, 80)
  const w = pair.relaxed
  assert.equal(w.format, 'jushuo/3')
  assert.deepEqual(restore(serialize(w)), w)
  assert.deepEqual(replay(w, 0).residents, replay(pair.baseline, 0).residents)
  assert.deepEqual(advance(fork(w, 2, '相同日程'), 10).messages, w.messages)
  assert.deepEqual(rosters(advance(changeRules(w, { authority: 0.5 }))), rosters(w))
  const portable = portableScenario(pair)!
  const loaded = parseScenario(JSON.stringify(scenarioFile(portable)))
  assert.deepEqual(pairedExperiment(loaded.spec).baseline.messages, pair.baseline.messages)
  assert.equal(differences(pair.baseline, pairedExperiment(scenario, 80).baseline).sameOrigin, false)
  const tampered = JSON.parse(serialize(w))
  tampered.residents[0].agenda = agenda
  tampered.residents[1].agenda = agenda
  tampered.config.knowledge.coverage = 0
  assert.throws(() => restore(JSON.stringify(tampered)))
  assert.equal(pairedExperiment(scenario, 80).baseline.format, 'jushuo/2')
})
