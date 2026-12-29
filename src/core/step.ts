import { project } from './isolation.ts'
import { decide } from './decision.ts'
import { localSeed, round, unit } from './random.ts'
import { parseEvent, requireText, variantKey } from './content.ts'
import type { ArchivedEdit, Message, ModelRecord, Proposal, World } from './types.ts'
import type { Beliefs, Received } from './isolation.ts'

export type Model = (inbox: Received[], beliefs: Beliefs) => Promise<Proposal>

function plan(world: World) {
  const choices = []
  for (const actor of world.residents) {
    if (!actor.inbox.length) continue
    const batches = new Map<number, Message[]>()
    for (const id of actor.inbox) {
      const m = world.messages[id]
      if (!batches.has(m.topic)) batches.set(m.topic, [])
      batches.get(m.topic)!.push(m)
    }
    // A topic ID belongs to the observer. An unrelated injection elsewhere must
    // not shift this person's draws. Only batches present in their inbox count.
    let localBatch = 0
    for (const [topic, batch] of batches) {
      const previous = world.messages[actor.beliefs[topic]?.message]
      const entropy = localSeed(world.config.seed, actor.id, localBatch++, world.tick + 1)
      const view = project(batch, actor, previous, world.rules, entropy)
      const decision = decide(view.inbox, view.beliefs)
      const highValue =
        batch[decision.pick].hop > 0 && decision.to.length > 0 && view.beliefs.contacts.length >= 5
      choices.push({ actor: actor.id, topic, batch, view, decision, highValue })
    }
  }
  return choices
}

// All choices are made against the same tick. Delivery becomes visible only at the next tick.
function commit(world: World, choices: ReturnType<typeof plan>, records: ModelRecord[]): World {
  const tick = world.tick + 1
  const residents = world.residents.map((person) => ({
    ...person,
    inbox: [] as number[],
    beliefs: { ...person.beliefs },
  }))
  const messages = [...world.messages]
  const log = [...world.log]
  const commands = [...world.commands]
  let modelIndex = 0
  for (const { actor, topic, batch, decision: d, highValue } of choices) {
    const person = residents[actor]
    const parent = batch[d.pick]
    const model = highValue && records.length > 0
    if (model) {
      const record = records[modelIndex++]
      if (!record || record.tick !== tick || record.actor !== actor || record.topic !== topic) {
        throw new Error('模型记录与决策节点不一致')
      }
      let output: Proposal = null
      if (record.output !== null) {
        if (d.evidence.archived) throw new Error('同一节点存在两个改写来源')
        const { content, reason, raw } = record.output
        output = { content: parseEvent(content), reason: requireText(reason) }
        if (raw !== undefined) output.raw = requireText(raw, 16000)
        d.payload = output.content
        d.reason = output.reason
        const edited = variantKey(d.payload) !== variantKey(parent) || d.payload.text !== parent.text
        d.action = edited ? 'edit' : 'forward'
        d.mutation = edited ? '模型改写' : null
      }
      commands.push({ kind: 'model', tick, actor, topic, output })
    }
    const previous = person.beliefs[topic]
    let trustDelta = 0
    person.relations = person.relations.map((edge) => {
      if (edge.to !== parent.from) return edge
      const trust = unit(edge.trust + d.trustDelta)
      trustDelta = round(trust - edge.trust)
      return { ...edge, trust }
    })
    person.mood = unit(person.mood + (d.mood - world.residents[actor].mood))
    person.beliefs[topic] = {
      message: d.keepPrior ? previous.message : parent.id,
      confidence: d.confidence,
      lastTick: tick,
      heard: (previous?.heard ?? 0) + batch.length,
      action: d.action,
    }

    const outputs = d.to.map((to) => {
      const id = messages.length
      messages.push({
        ...d.payload,
        id,
        topic,
        tick,
        from: actor,
        to,
        hop: parent.hop + 1,
        chain: [...parent.chain, to],
        parent: parent.id,
        mutation: d.mutation,
      })
      residents[to].inbox.push(id)
      return id
    })
    log.push({
      tick,
      topic,
      actor,
      action: d.action,
      reason: d.reason,
      confidence: d.confidence,
      inputs: batch.map((m) => m.id),
      selected: parent.id,
      outputs,
      mood: person.mood,
      trustDelta,
      model,
      evidence: d.evidence,
    })
  }
  if (modelIndex !== records.length) throw new Error('存在多余的模型输出')
  return { ...world, tick, residents, messages, log, commands }
}

// A v1 snapshot recorded outgoing wording but used an obsolete rewrite policy.
// Accept only a recorded payload for an actual mutation trial. Sender, recipients,
// adoption, probabilities and relationship updates are always recomputed locally.
function applyArchive(world: World, choices: ReturnType<typeof plan>, archived: ArchivedEdit[]) {
  const commands = [...world.commands]
  let index = 0
  for (const { actor, topic, decision } of choices) {
    const item = archived[index]
    if (!item || item.actor !== actor || item.topic !== topic) continue
    const { tick, mutation } = item
    if (
      tick !== world.tick + 1 ||
      !decision.evidence.evolution ||
      !['范围扩大', '后果推断', '时间偏移', '修饰膨胀', '地点泛化', '省略细节'].includes(mutation)
    ) {
      throw new Error('旧版改写与决策节点不一致')
    }
    const content = parseEvent(item.content)
    delete decision.evidence.evolution
    decision.evidence.archived = true
    decision.action = 'edit'
    decision.mutation = mutation
    decision.reason = mutation
    decision.payload = content
    commands.push({ kind: 'archive', tick, actor, topic, mutation, content })
    index++
  }
  if (index !== archived.length) throw new Error('旧版历史中存在未匹配的节点')
  return { ...world, commands }
}

export function step(world: World, records: ModelRecord[] = [], archived: ArchivedEdit[] = []) {
  if (world.tick >= world.config.duration) return world
  const choices = plan(world)
  return commit(archived.length ? applyArchive(world, choices, archived) : world, choices, records)
}

// Optional asynchronous plugin. Commit only after every selected interaction succeeds.
export async function stepWithModel(world: World, model: Model): Promise<World> {
  if (world.tick >= world.config.duration) return world
  const choices = plan(world)
  const records: ModelRecord[] = []
  for (const { actor, topic, highValue, view } of choices) {
    if (highValue) {
      const output = await model(view.inbox, view.beliefs)
      records.push({ tick: world.tick + 1, actor, topic, output: structuredClone(output) })
    }
  }
  return commit(world, choices, records)
}
