import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { createSociety, advance } from '../src/society/engine.ts'
import { launch, progress, report, markdown, resumeComparison, table } from '../src/society/parallel.ts'
import { trial, summarize, type Trial } from '../src/society/study.ts'
import { pairedCSV, summaryText, type Study } from '../src/society/study-report.ts'

const {
  values: { out },
} = parseArgs({ options: { out: { type: 'string', default: 'results/society' } } })
const read = (...p: string[]) => readFile(resolve(join(out, ...p)), 'utf8')
const data: Study = JSON.parse(await read('summary.json'))
assert.ok(data.samples.length > 0 && data.seeds.length > 0)
if (out === 'results/society') {
  assert.deepEqual(
    data.seeds,
    Array.from({ length: 100 }, (_, i) => i),
  )
  assert.equal(data.samples.length, 17)
}
const runs: Trial[] = []
for (const s of data.samples) {
  const folder = s.design.scenario + '-' + s.plan
  const saved = resumeComparison(await read(folder, 'comparison.json'))
  const sample = report(saved)
  assert.equal(await read(folder, 'comparison.md'), markdown(sample))
  assert.equal(await read(folder, 'metrics.csv'), table(sample))
  const repeated: Trial[] = []
  for (const seed of data.seeds) {
    const origin = advance(createSociety({ ...s.design, seed }), s.fork)
    const batch = progress(launch(origin, s.fork, s.plan))
    const result = trial(batch)
    if (seed === sample.config.seed) assert.deepEqual(sample, report(batch))
    for (const [index, { world }] of batch.lanes.entries()) {
      // Independently recount the outcomes from the individual-level history.
      const frames = world.timeline.filter((f) => f.tick > s.fork && f.topic === 0)
      const observations = frames.map(
        (f) => f.people.filter((p) => p.known && p.act && p.belief < 0.5).length,
      )
      const lane = result.lanes[index]
      const known = frames.map((f) => f.people.filter((p) => p.known).length)
      const exposure = known.reduce((a, b) => a + b, 0)
      const diff = observations.reduce((a, b) => a + b, 0)
      assert.equal(lane.knownPersonSteps, exposure)
      assert.equal(lane.doubtingPersonSteps, diff)
      assert.equal(lane.firstRead, known[0])
      assert.equal(lane.firstAll, frames[observations.indexOf(world.people.length)]?.tick ?? null)
      assert.equal(lane.gapKnown, Number((diff / exposure).toFixed(6)))
      assert.equal(lane.peak, Math.max(...observations))
      assert.equal(lane.ever, Number(observations.some((n) => n === world.people.length)))
      assert.equal(lane.finalAll, Number(observations.at(-1) === world.people.length))
      assert.equal(
        lane.gap,
        Number((observations.reduce((a, b) => a + b, 0) / (frames.length * world.people.length)).toFixed(6)),
      )
      assert.equal(lane.acting, world.people.filter((p) => p.minds[0].act).length)
      assert.equal(lane.know, world.people.filter((p) => p.minds[0].heard > 0).length)
      assert.ok(world.people.every((p) => p.minds[0].heard > 0 || !p.minds[0].act))
      const misses = world.people.filter((p) => {
        const others = world.people.filter((o) => o.id !== p.id)
        const majority = others.filter((o) => o.minds[0].belief > 0.5).length > others.length / 2
        const estimate = p.minds[0].expectation
        return estimate !== 0.5 && estimate > 0.5 !== majority
      })
      assert.equal(lane.wrongMajority, misses.length)
      let bans = 0
      for (const g of world.groups) {
        const barred = world.people
          .filter(
            (p) =>
              !g.members.includes(p.id) &&
              g.members.filter((i) => world.people[i].contacts.some((c) => c.id === p.id && c.excluded))
                .length >
                g.members.length / 2,
          )
          .map((p) => p.id)
        assert.deepEqual(g.barred, barred)
        for (const i of g.members) assert.deepEqual(world.people[i].barred, barred)
        bans += barred.length
      }
      assert.equal(lane.groupExclusions, bans)
      assert.ok(world.people.every((p) => p.memory.length <= world.rules.capacity))
      for (const m of world.messages) {
        if (m.parent !== null) {
          assert.ok(m.parent < m.id)
          assert.equal(world.messages[m.parent].root, m.root)
          assert.equal(world.messages[m.parent].hop + 1, m.hop)
        }
        if (world.issues[m.topic].erased !== null) assert.ok(!m.signed)
      }
    }
    repeated.push(result)
  }
  assert.deepEqual(summarize(repeated), s)
  runs.push(...repeated)
  console.log(folder, '复核通过', repeated.length)
}
assert.equal(await read('pairs.csv'), pairedCSV(runs))
assert.equal(await read('report.md'), summaryText(data))
console.log(`已重跑 ${runs.length * 4} 个世界，逐人计数、消息链、CSV、回放与报告一致。`)
