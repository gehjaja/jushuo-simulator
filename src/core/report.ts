import { observationFor, track, type Observation } from './observation.ts'
import { knows } from './knowledge.ts'
import type { ObservationOptions } from './batch.ts'
import { differences, firstDivergence, measure, series, trace, explainSelection } from './metrics.ts'
import type { Entry, World } from './types.ts'

function arm(world: World, topic: number, observation: Observation) {
  const metrics = measure(world, topic)
  const match = track(world, topic, observation)
  const path = match ? trace(world, match.message) : []
  return {
    config: world.config,
    branch: world.branch,
    name: world.branch.name,
    tick: world.tick,
    topic: world.topics[topic] ?? null,
    rules: world.rules,
    metrics,
    trend: series(world, topic),
    modelInteractions: world.commands.filter((c) => c.kind === 'model').length,
    archivedEdits: world.commands.filter((c) => c.kind === 'archive').length,
    match,
    trace: path.map((m) => {
      const entry = world.log.find((e) => e.outputs.includes(m.id))
      return {
        tick: m.tick,
        from: world.residents[m.from].name,
        to: world.residents[m.to].name,
        text: m.text,
        mutation: m.mutation,
        ...(entry?.evidence?.evolution
          ? { selection: entry.evidence.evolution, choice: explainSelection(world, entry) }
          : {}),
      }
    }),
    milestones: metrics.milestones.map((m) => ({
      ...m,
      name: world.residents[m.actor].name,
      text: world.messages[m.message].text,
    })),
  }
}

// Include the human-readable result of the choice, not just message indices
// that require a separate snapshot to interpret.
function explain(world: World, entry: Entry | null) {
  if (!entry) return null
  const output = world.messages[entry.outputs[0]]
  return {
    ...entry,
    transmission: output
      ? {
          text: output.text,
          mutation: output.mutation,
          recipients: entry.outputs.map((id) => world.residents[world.messages[id].to].name),
        }
      : null,
  }
}

export function buildComparison(left: World, right: World, options: ObservationOptions = {}) {
  const { leftTopic = 0, rightTopic = 0 } = options
  const observation = observationFor(left, leftTopic, options.phrase, options.exactImpact)
  const diff = differences(left, right)
  const knowledgeChanges =
    diff.knowledgeOnly && leftTopic === rightTopic
      ? (left.config.agenda ?? []).flatMap((item, index) =>
          left.residents.flatMap((person) => {
            const a = knows(person, item),
              b = knows(right.residents[person.id], item)
            return a === b
              ? []
              : [{ id: person.id, name: person.name, activity: item.activity, index, left: a, right: b }]
          }),
        )
      : undefined
  const first = firstDivergence(left, right, leftTopic, rightTopic)
  const models = (w: World) => JSON.stringify(w.commands.filter((c) => c.kind === 'model'))
  return {
    sameOrigin: diff.sameOrigin && leftTopic === rightTopic,
    ...(knowledgeChanges ? { knowledgeChanges } : {}),
    rulesChanged: diff.rules,
    earlierRules: diff.earlierRules,
    modelHistoryDiffers: models(left) !== models(right),
    observation,
    firstDivergence: first && {
      tick: first.tick,
      actor: first.actor,
      name: left.residents[first.actor].name,
      left: explain(left, first.left),
      right: explain(right, first.right),
    },
    branches: [arm(left, leftTopic, observation), arm(right, rightTopic, observation)],
  }
}
