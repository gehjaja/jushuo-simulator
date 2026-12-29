import { createSociety, apply, advance } from './engine.ts'
import { launch, progress } from './parallel.ts'
// First qualifying seed from the fixed 1100–2099 sample. No scripted actions.
export function localExample() {
  return progress(
    launch(createSociety({ scenario: 'morning', seed: 1115, audience: 'neighbors' }), 0, 'script'),
  )
}
export function echoExample() {
  // This fixed network lets the author reach all five intermediaries without
  // reaching the listener. Every relay is an ordinary permitted player move.
  const base = createSociety({ seed: 10, population: 10, density: 0.86, rules: { sharing: 0, checking: 0 } })
  const person = 6,
    topic = 1
  const issue = {
    claim: '校园巴士本周末停运',
    fact: '本周末巴士照常发车。',
    truth: false,
    yes: '改乘地铁',
    no: '照常乘车',
  }
  let world = apply(
    base,
    { role: 'god' },
    { type: 'introduce', issue, from: 0, side: 1, audience: 'neighbors' },
  )
  const message = world.messages.at(-1)!.id
  for (const actor of [1, 2, 3, 4, 5]) {
    world = apply(
      world,
      { role: 'resident', id: actor },
      { type: 'move', actor, move: { topic, talk: 'relay', to: person, message } },
    )
  }
  return { world: advance(world, 2), person, topic }
}
export function volunteerExample(seed = 42) {
  const base = createSociety({ scenario: 'party', seed })
  const next = apply(
    base,
    { role: 'resident', id: 0 },
    { type: 'move', actor: 0, move: { topic: 0, talk: 'silent', act: true } },
  )
  return advance(next, 3)
}
