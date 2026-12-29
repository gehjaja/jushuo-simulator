// A single ordinary player action. The subject was selected after the first
// (seed 1115) comparison, so both robustness checks are descriptive.
import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { advance, apply, createSociety } from '../src/society/engine.ts'
import { residentView } from '../src/society/access.ts'
import { current } from '../src/society/metrics.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
import type { Society } from '../src/society/types.ts'

const dir = 'results/society-player'
const save = (name: string, data: string) => writeFile(join(dir, name), data)
await mkdir(dir, { recursive: true })
const start = (seed: number) =>
  advance(createSociety({ scenario: 'morning', seed, audience: 'neighbors', rules: { checking: 0 } }), 2)
const initial = start(1115)
const actor = 9
const person = initial.people[actor].name
const seen = (w: Society, id: number) =>
  (residentView(w, id).minds.find((m) => m.prompt.id === 0)?.heard ?? 0) > 0
const manual = (w: Society, id: number, talk: 'silent' | 'check') =>
  advance(apply(w, { role: 'resident', id }, { type: 'move', actor: id, move: { topic: 0, talk } }))

function compare(w: Society, id: number) {
  const eligible = seen(w, id)
  const auto = advance(w)
  const silent = eligible ? manual(w, id, 'silent') : auto
  const check = eligible ? manual(w, id, 'check') : auto
  // S and C both replace automatic speech for this step only. Neither submits
  // an attendance choice. The private receipt arrives after the step's choices.
  assert.deepEqual(check.timeline.slice(0, 3), silent.timeline.slice(0, 3))
  const before = silent.timeline[3]
  assert.deepEqual(check.timeline[3], {
    ...before,
    receipts: before.receipts + Number(eligible),
    origins: before.origins + Number(eligible),
  })
  const checks = check.messages.filter((m) => m.kind === 'check')
  assert.equal(checks.length, Number(eligible))
  if (eligible) {
    assert.deepEqual(checks[0].to, [id])
    assert.equal(checks[0].tick, 3)
    assert.equal(checks[0].signed, true)
    assert.equal(check.commands.length, 1)
    assert.equal(check.people[id].minds[0].lastCheck, 3)
  }
  assert.equal(silent.messages.filter((m) => m.kind === 'check').length, 0)
  for (const world of [auto, silent, check]) {
    const frame = current(world)
    assert.equal(frame.acting, world.people.filter((p) => p.minds[0].act).length)
    assert.equal(frame.know, world.people.filter((p) => p.minds[0].heard > 0).length)
    assert.equal(world.rules.checking, 0)
    assert.ok(
      world.commands.every(({ op }) => op.type === 'move' && op.actor === id && op.move.act === undefined),
    )
  }
  const a = current(auto),
    s = current(silent),
    c = current(check)
  return {
    seed: w.config.seed,
    id,
    name: w.people[id].name,
    eligible: Number(eligible),
    autonomous: a.acting,
    silent: s.acting,
    check: c.acting,
    difference: c.acting - s.acting,
    knownSilent: s.know,
    knownCheck: c.know,
    doubtSilent: s.doubtingAction,
    doubtCheck: c.doubtingAction,
    retained: check.people.filter((p) => p.memory.some((m) => m.signed)).length,
  }
}
type Pair = ReturnType<typeof compare>
async function describe(list: Pair[], name: string, label: string) {
  const result = [Object.keys(list[0]), ...list.map((r) => Object.values(r))]
  await save(name + '.csv', result.map((r) => r.join(',')).join('\n') + '\n')
  const eligible = list.filter((r) => r.eligible)
  assert.ok(eligible.length)
  const mean = (items: Pair[], f: (r: Pair) => number) =>
    (items.reduce((s, x) => s + f(x), 0) / items.length).toFixed(2)
  const lower = eligible.filter((r) => r.difference < 0).length
  const higher = eligible.filter((r) => r.difference > 0).length
  const tied = eligible.length - lower - higher
  return [
    '## ' + label,
    '',
    `在 ${list.length} 组中，${eligible.length} 组符合第 2 步已经读过消息的条件。比较查证与沉默，末步缺席人数在 ${lower} 组减少，${tied} 组持平，${higher} 组增加。`,
    '',
    `在符合条件的组中，完全自主、沉默一步、查证一次的末步平均缺席人数分别是 ${mean(eligible, (r) => r.autonomous)}、${mean(eligible, (r) => r.silent)} 和 ${mean(eligible, (r) => r.check)}。先逐组相减，再取平均，查证减沉默为 ${mean(eligible, (r) => r.difference)} 人。`,
    '',
    ...(eligible.length === list.length
      ? []
      : [
          `另有 ${list.length - eligible.length} 组到第 2 步还没读过消息，三个条件都不进行手动操作。把这些组也计入，平均差为 ${mean(list, (r) => r.difference)} 人。`,
          '',
        ]),
    `[逐组对照](./${name}.csv)`,
    '',
  ]
}

assert.ok(seen(initial, actor))
const silent = manual(initial, actor, 'silent')
const check = manual(initial, actor, 'check')
for (const [name, w] of [
  ['start', initial],
  ['silent', silent],
  ['check', check],
] as const) {
  const data = serialize(w, true)
  assert.deepEqual(restore(data), w)
  await save(name + '.json', data)
}
const people = initial.people.filter((p) => seen(initial, p.id)).map((p) => compare(initial, p.id))
const subject = people.find((p) => p.id === actor)!
assert.equal(subject.silent, current(silent).acting)
assert.equal(subject.check, current(check).acting)
const seeds = Array.from({ length: 100 }, (_, seed) => compare(start(seed), actor))
const lines = [
  '# 一个人私下查一次课表，会改变多少人的决定？',
  '',
  `种子 1115 里，${person}在第 2 步选择保持沉默，到第 12 步有 **${subject.silent} 人缺席**。只把这次交流改为私下查证，末步有 **${subject.check} 人缺席**。此时 ${subject.retained} 人的记忆中仍有带签名的课表记录。两条时间线都没有指定任何人的出勤选择。`,
  '',
  '这是事后选择的个案。先在[局部首发的查证对照](../society-confirm/example.md)中找到最早出现行动分歧的居民，再让玩家控制她的一次交流。以下换人和换种子的对照是探索性检查。',
  '',
  '## 亲手试一次',
  '',
  '1. 在网页地址后加上 `?society=morning&seed=1115&audience=neighbors&checking=0&t=2&resident=9`。或在离线版「实验存档」导入[第 2 步起点](./start.json)，选择扮演赵一诺。',
  '2. 保持“根据本人的判断决定”，选择“私下查证”和“直接查阅该议题的记录”。提交一次，确认收到回执后结束扮演，拖动时间条到第 12 步。',
  '3. 回到同一起点，把“私下查证”改为“保持沉默”，重复一次。也可以导入[查证回放](./check.json)和[沉默回放](./silent.json)。',
  '',
  '全局自主查证倾向为 0，只有指定玩家可以在这一步查档。两个手动条件都会替代她这一步的自动发言。回执在第 3 步末送达，第 4 步才参与判断。之后恢复全部自主交流，签名回执可以沿原有关系网传递。',
  '',
  '| 步 | 沉默后知晓 | 查证后知晓 | 沉默后缺席 | 查证后缺席 | 沉默后不信却缺席 | 查证后不信却缺席 |',
  '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...silent.timeline.map((s, i) => {
    const c = check.timeline[i]
    return (
      '| ' + [i, s.know, c.know, s.acting, c.acting, s.doubtingAction, c.doubtingAction].join(' | ') + ' |'
    )
  }),
  '',
  ...(await describe(people, 'people', '保持种子 1115，改由每位已读者各查一次')),
  ...(await describe(seeds, 'seeds', '保持同一居民编号，换成原来的 100 个种子')),
  '每组都从同一步分支，只让一个人操作一次。同一世界中的居民相互影响，不能将换人所得各组当作独立样本。未读者仍可接收新消息，缺席人数的变化既可能来自已读者改变选择，也可能来自知晓范围变化。签名回执可信、能被原样转述是模型假设，结果不能外推到真实社会。',
  '',
  '运行 `npm run society:player` 重建并核对三份回放、两张配对表与本报告。表中 eligible 表示第 2 步是否已读。autonomous、silent 和 check 记录末步缺席人数，difference 是 check 减 silent。known 和 doubt 两组列记录末步知晓人数和不信却缺席人数。retained 表示查证组末步仍持有签名回执的人数。',
  '',
]
await save('report.md', lines.join('\n'))
console.log('已核对', person, '的两条时间线，', people.length, '位已读者和', seeds.length, '个配对种子。')
