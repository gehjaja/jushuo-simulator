import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { advance } from '../src/core/engine.ts'
import { campusExperiment } from '../src/core/experiment.ts'
import { trackClaim } from '../src/core/metrics.ts'
import { restore, serialize, fork, journal, resume, replay } from '../src/core/snapshot.ts'
import { arms, reseed } from '../src/core/batch.ts'

const historical = (side: string) =>
  readFileSync(new URL('../benchmarks/v1/' + side + '.snapshot.json', import.meta.url), 'utf8')

test('full v1 snapshots replay their actual messages, while forks only generate new edits with the current policy', () => {
  const current = campusExperiment()
  for (const side of arms) {
    const raw = historical(side)
    const input = JSON.parse(raw)
    const imported = restore(raw)
    assert.equal(imported.format, 'jushuo/2')
    assert.deepEqual(imported.residents, input.residents)
    assert.deepEqual(imported.messages, input.messages)
    assert.deepEqual(imported.topics, input.topics)
    const edits = imported.log.filter((e) => e.action === 'edit')
    assert.ok(edits.length > 0)
    assert.equal(imported.commands.filter((c) => c.kind === 'archive').length, edits.length)
    assert.ok(edits.every((e) => e.evidence?.archived === true && !e.evidence.evolution))
    const previous = trackClaim(imported)
    if (previous) assert.equal(previous.origin, 'archive')
    assert.deepEqual(resume(journal(imported)), imported)
    assert.deepEqual(restore(serialize(imported)), imported)
    const middle = replay(imported, 4)
    assert.deepEqual(
      middle.messages,
      imported.messages.filter((m) => m.tick <= 4),
    )
    const sidePath = advance(fork(imported, 4, '续跑'), 12)
    assert.ok(sidePath.commands.every((c) => c.kind !== 'archive' || c.tick <= 4))
    assert.deepEqual(restore(serialize(sidePath)), sidePath)
    const rebuilt = advance(fork(imported, 0, '重算'), 12)
    assert.deepEqual(rebuilt.messages, current[side].messages)
    assert.ok(rebuilt.commands.every((c) => c.kind !== 'archive'))
    assert.throws(() => reseed({ baseline: imported, relaxed: current[side] }, 1), /旧版历史/)
  }
})

test('v1 imports reject inconsistent decisions, message trees, forged edits and truncated history', () => {
  const raw = historical('relaxed')
  const state = JSON.parse(raw)
  state.residents[1].mood = 0.201
  assert.throws(() => restore(JSON.stringify(state)))
  const tree = JSON.parse(raw)
  tree.messages[1].parent = null
  assert.throws(() => restore(JSON.stringify(tree)))
  const old = JSON.parse(raw)
  old.log = []
  assert.throws(() => restore(JSON.stringify(old)))
  const verified = restore(raw)
  const log = journal(verified)
  const edit = log.commands.find((c) => c.kind === 'archive')!
  assert.ok(edit && edit.kind === 'archive')
  edit.actor = 999
  assert.throws(() => resume(log))
  assert.throws(() => restore(JSON.stringify({ ...journal(verified), format: 'jushuo/1' })), /完整/)
})
