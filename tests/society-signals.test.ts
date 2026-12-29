import assert from 'node:assert/strict'
import test from 'node:test'
import { decide, viewOf } from '../src/society/cognition.ts'
import { createSociety, apply, advance } from '../src/society/engine.ts'
import { launch, progress, resumeComparison, saveComparison } from '../src/society/parallel.ts'
import { restore, serialize } from '../src/society/snapshot.ts'
import { trial, playTrial } from '../src/society/study.ts'
import type { Policy } from '../src/society/types.ts'

test('speech and action contribute independently to the perceived consensus, leaving the same private evidence', () => {
  const w = createSociety({ density: 1 })
  const me = w.people[1]
  // The same speaker says yes but goes to class. A visible choice overrides hearsay.
  me.signals = [{ from: 0, topic: 0, act: false, term: null }]
  const run = (peerEvidence: Policy['peerEvidence']) => {
    const { inbox, beliefs } = viewOf(me, { ...w.rules, peerEvidence }, 1, 42)
    return decide(inbox, beliefs).minds[0]
  }
  const both = run('both'),
    speech = run('speech'),
    actions = run('actions'),
    neither = run('none')
  assert.ok(speech.expectation > 0.7 && actions.expectation < 0.3)
  assert.equal(both.expectation, actions.expectation)
  assert.equal(neither.expectation, 0.5)
  assert.deepEqual(
    [both, speech, actions, neither].map((m) => m.peerCount),
    [1, 1, 1, 0],
  )
  for (const m of [speech, actions, neither]) {
    assert.equal(m.belief, both.belief)
    assert.deepEqual(m.used, both.used)
    assert.equal(m.sources, both.sources)
  }
})

test('the channel comparison changes a single rule and preserves the original arm and journals', () => {
  const source = createSociety({ seed: 42 })
  assert.ok(!Object.hasOwn(source.rules, 'peerEvidence'))
  const split = launch(source, 0, 'signals')
  const first = progress(split, 1)
  const [a, b, c, d] = first.lanes.map((l) => l.world)
  assert.deepEqual(a, advance(source, 1))
  assert.deepEqual(
    a.people.map((p) => p.minds[0].expectation),
    b.people.map((p) => p.minds[0].expectation),
  )
  assert.equal(a.people[0].minds[0].expectation, 0.5)
  for (const w of [c, d]) assert.ok(w.people.every((p) => p.minds[0].expectation === 0.5))
  const end = progress(split)
  for (const [i, rule] of (['speech', 'actions', 'none'] as const).entries()) {
    const w = end.lanes[i + 1].world
    assert.deepEqual(w.rules, { ...source.rules, peerEvidence: rule })
    assert.deepEqual(restore(serialize(w, true)), w)
  }
  assert.deepEqual(resumeComparison(saveComparison(end)), end)
  assert.deepEqual(playTrial(trial(end)), end)
})

test('removing both channels part way through the timeline lets old estimates decay and rejects invalid channels', () => {
  const w = advance(createSociety({ rules: { checking: 0 } }), 2)
  const change = (peerEvidence: Policy['peerEvidence']) =>
    apply(w, { role: 'god' }, { type: 'rules', patch: { peerEvidence } })
  const blocked = advance(change('none'), 3)
  const old = w.people[1].minds[0]
  const next = blocked.people[1].minds[0]
  assert.ok(old.expectation > next.expectation && next.expectation > 0.5)
  assert.equal(next.peerCount, 0)
  assert.throws(() => change('hidden' as Policy['peerEvidence']))
  assert.throws(() => createSociety({ rules: { peerEvidence: null as never } }))
  const same = progress(launch(change('none'), 2, 'signals'))
  assert.equal(same.lanes[3].changed, false)
  assert.deepEqual(same.lanes[0].world, same.lanes[3].world)
})
