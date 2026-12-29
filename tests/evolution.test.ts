import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { campusText } from '../src/core/world.ts'
import { parseEvent, variantKey } from '../src/core/content.ts'
import { rewrite, evolution, operators, type Operator, type Activity } from '../src/core/evolution.ts'
import { createWorld, inject, changeRules, advance } from '../src/core/engine.ts'
import { differences } from '../src/core/metrics.ts'
import { replay, fork, serialize, restore } from '../src/core/snapshot.ts'
import { project } from '../src/core/isolation.ts'

const lone = (key?: Operator) =>
  evolution({ weights: Object.fromEntries(operators.map((k) => [k, Number(k === key)])) })
const activities: Activity[] = [
  { time: '周五', venue: '港口', organizer: '航运社', activity: '环岛游' },
  { time: '周五', venue: '港口', organizer: '学校', activity: '实习' },
  { time: '周六', venue: '港口', organizer: '市民中心', activity: '徒步' },
  { time: '周五', venue: '会场', organizer: '市民中心', activity: '观影' },
]
const notice = parseEvent({
  time: '周五',
  location: '港口东区',
  event: '航道维护',
  impact: '仅关闭一个泊位两小时',
})
const broad = { ...notice, impact: '港口全面停用' }

test('default rules contain no campus objects and the control path never invents an activity', () => {
  for (const path of ['evolution', 'decision', 'step', 'isolation']) {
    const src = readFileSync(new URL('../src/core/' + path + '.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(src, /夜跑|操场|看台|天文社|关灯|trackClaim|mentionsCancellation|observation/)
  }
  assert.doesNotMatch(JSON.stringify(evolution()), /夜跑|操场|看台|天文社|关灯/)
  const first = rewrite(parseEvent(campusText), 0, lone('scope'))
  assert.equal(first.type, '范围扩大')
  for (let i = 0; i < 100; i++) {
    const next = rewrite(first.content, i / 100)
    assert.doesNotMatch(next.content.text, /夜跑/)
    assert.notEqual(next.type, '后果推断')
  }
})

test('implications depend on a broad disruption and a matching personal agenda; all alternatives are sampled', () => {
  const rules = lone('consequence')
  const general = rewrite(notice, 0.2, lone('scope'), activities)
  assert.equal(general.type, '范围扩大')
  assert.equal(rewrite(notice, 0, rules, activities).type, null)
  assert.equal(rewrite(general.content, 0, rules, []).type, null)
  const outcomes = new Set<string>()
  for (let i = 0; i < 60; i++) {
    const step = rewrite(general.content, (i + 0.5) / 60, rules, activities)
    assert.equal(step.type, '后果推断')
    outcomes.add(step.content.impact)
  }
  assert.deepEqual(
    [...outcomes].sort(),
    [
      '航运社取消环岛游',
      '航运社推迟环岛游',
      '航运社调整环岛游',
      '学校取消实习',
      '学校推迟实习',
      '学校调整实习',
    ].sort(),
  )
  for (const impact of [
    '不会全面停用',
    '是否全面关闭？',
    '无须全部关闭',
    '全部关闭的消息不实',
    '局部关闭',
    '计划全面关闭',
    '全面开放',
  ]) {
    assert.equal(rewrite({ ...broad, impact }, 0.14, rules, activities).type, null, impact)
  }
  assert.equal(rewrite({ ...broad, location: '西码头' }, 0.5, rules, activities).type, null)
  assert.equal(rewrite({ ...broad, time: '下午三点' }, 0.5, rules, activities).type, null)
  assert.equal(
    rewrite(broad, 0.1, evolution({ ...rules, responses: ['调整'] }), activities).content.impact,
    '航运社调整环岛游',
  )
})

test('operators honor disabled weights, weighted intervals, non-applicability and exact literal replacement', () => {
  const weights = { ...lone().weights, time: 1, omit: 3 }
  const config = evolution({ weights })
  assert.equal(rewrite(notice, 0.249, config).type, '时间偏移')
  assert.equal(rewrite(notice, 0.25, config).type, '省略细节')
  assert.equal(rewrite(notice, 0.76, config).selection.rule, 'omit')
  const custom = evolution({
    ...lone(),
    substitutions: [{ name: '夸大人数', slot: 'impact', find: '2+人', replace: '$&百人', weight: 2 }],
  })
  const raw = parseEvent('开放日，2+人报名')
  const changed = rewrite(raw, 0.15, custom)
  assert.equal(changed.type, '自定义改写')
  assert.equal(changed.content.impact, '$&百人报名')
  assert.equal(rewrite(notice, 0.15, custom).type, null)
  assert.equal(rewrite(notice, 0.15, lone()).type, null)
  assert.equal(rewrite(notice, 0.15, lone('assert')).type, null)
  assert.equal(rewrite({ ...notice, impact: '可能延误' }, 0.5, lone('assert')).content.impact, '延误')
  assert.equal(
    rewrite(notice, 0.32, evolution({ ...lone('qualify'), qualifiers: ['小道消息'] })).content.modifiers[0],
    '小道消息',
  )
  const nearLimit = parseEvent({ ...notice, event: 'a'.repeat(500) })
  const overflow = evolution({
    ...lone(),
    substitutions: [{ name: '扩写', slot: 'event', find: 'a', replace: 'bb', weight: 2 }],
  })
  assert.equal(rewrite(nearLimit, 0, overflow).type, null)
})

test('invalid and unknown policy fields fail before simulation and do not mutate their input', () => {
  for (const value of [
    { weights: { omit: -1 } },
    { weights: { time: NaN } },
    { weights: { magic: 4 } },
    { weights: { time: 101 } },
    { weights: { time: 0.3 } },
    { responses: [] },
    { qualifiers: [''] },
    { substitutions: [{ name: '非法', slot: 'parent', find: 'a', replace: 'b', weight: 1 }] },
    { target: '故意放入结论' },
  ]) {
    assert.throws(() => evolution(value as never))
  }
  assert.throws(() => createWorld({ agenda: [{ ...activities[0], activity: '' }] }))
  assert.throws(() => createWorld({ agenda: [activities[0], activities[0]] }))
  const changed = changeRules(createWorld(), { evolution: { weights: { scope: 0 } } })
  assert.equal(changed.rules.evolution.weights.scope, 0)
  assert.equal(changed.rules.evolution.weights.time, 1)
  assert.equal(createWorld().rules.evolution.weights.scope, 1)
})

test('agenda and policy are frozen local copies and not a channel for arbitrary global state', () => {
  const input = structuredClone(activities)
  const before = inject(createWorld({ agenda: input }), notice)
  input[0].activity = '外部更改'
  const actor = before.residents[0]
  const view = project([before.messages[0]], actor, undefined, before.rules, 99)
  assert.deepEqual(view.beliefs.agenda, activities)
  assert.notEqual(view.beliefs.agenda, actor.agenda)
  assert.notEqual(actor.agenda, before.residents[1].agenda)
  assert.throws(() => {
    view.beliefs.agenda![0].activity = '越界'
  })
  assert.throws(() => {
    view.beliefs.rules.evolution.weights.scope = 9
  })
  assert.equal(Object.isFrozen(before.rules.evolution.weights), false)
  assert.equal(Object.isFrozen(actor.agenda), false)
  assert.ok(!JSON.stringify(view).includes('外部更改'))
})

test('new custom policies are logged, cloneable, respected at the correct tick and faithfully replayed', () => {
  const source = inject(createWorld({ density: 1, population: 12, seed: 17, agenda: activities }), notice)
  const first = advance(source)
  const custom = changeRules(first, {
    mutation: 1,
    evolution: {
      ...lone(),
      substitutions: [{ name: '夸大范围', slot: 'impact', find: '一个', replace: '十个', weight: 1 }],
    },
  })
  const end = advance(custom, 11)
  assert.ok(end.messages.some((m) => m.mutation === '自定义改写' && m.impact.includes('十个')))
  assert.ok(end.log.some((e) => e.evidence?.evolution?.rule === 'custom:0'))
  assert.deepEqual(restore(serialize(end)), end)
  assert.deepEqual(replay(end, 0), source)
  assert.deepEqual(replay(end, 1), custom)
  const alternative = advance(fork(end, 1, '禁用', { evolution: lone() }), 11)
  assert.ok(alternative.messages.every((m) => variantKey(m) === variantKey(notice)))
  assert.ok(altNone(alternative.log))
  assert.deepEqual(differences(end, alternative).rules, ['evolution'])
  assert.deepEqual(differences(end, restore(serialize(end))).rules, [])
  const reverted = changeRules(alternative, { evolution: custom.rules.evolution })
  assert.deepEqual(differences(end, reverted).earlierRules, ['evolution'])
  function altNone(log: typeof end.log) {
    return log.some((e) => e.action === 'forward' && e.evidence?.evolution?.rule === null)
  }
})

test('free text can use a public schedule to recognize unfamiliar place and time words, without inventing missing fields', () => {
  const local = [{ venue: '橘子湾码头', time: '星期六黄昏', organizer: '渔业协会', activity: '轮渡观光' }]
  const text = '星期六黄昏进行检修，仅关闭橘子湾码头一个泊位'
  const w = inject(createWorld({ agenda: local }), text)
  assert.equal(w.topics[0].location, '橘子湾码头')
  assert.equal(w.topics[0].time, '星期六黄昏')
  assert.equal(w.topics[0].event, '进行检修')
  assert.equal(w.topics[0].text, text)
  assert.ok(!w.topics[0].text.includes('轮渡观光'))
  assert.deepEqual(restore(serialize(w)), w)
  const missing = inject(createWorld({ agenda: local }), '进行检修，仅关闭一个泊位')
  assert.equal(missing.topics[0].location, '未说明')
  assert.equal(missing.topics[0].time, '未说明')
  const exact = inject(
    createWorld({ agenda: [{ ...local[0], time: '今晚八点', venue: '操场' }] }),
    campusText,
  )
  assert.deepEqual(exact.topics, inject(createWorld(), campusText).topics)
})

test('the inspector can explain the conditional probability of a choice using only rules at that step', async () => {
  const { conditions } = await import('../src/conditions.ts')
  const { pairedExperiment } = await import('../src/core/experiment.ts')
  const { explainSelection } = await import('../src/core/metrics.ts')
  const w = pairedExperiment(conditions()[1].spec, 80).relaxed
  const target = w.log.find((e) => e.tick === 3 && e.reason === '后果推断')!
  const details = explainSelection(w, target)!
  assert.equal(details.options.length, 5)
  assert.equal(details.options.find((c) => c.id === 'consequence')?.possibilities, 6)
  assert.equal(details.probability, 1 / 30)
  const changed = changeRules(replay(w, 3), {
    evolution: { weights: { consequence: 0 }, responses: ['合并'] },
  })
  assert.deepEqual(explainSelection(changed, target), details)
  assert.equal(explainSelection(w, w.log[0]), null)
})
