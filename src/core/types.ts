import type { Content, Mutation } from './content.ts'
import type { Knowledge } from './knowledge.ts'
import type { Activity, Evolution, EvolutionPatch, Selection } from './evolution.ts'

export type Config = {
  name: string
  template: 'campus' | 'community'
  seed: number
  population: number
  density: number
  startTime: string
  minutesPerTick: number
  duration: number
  agenda?: Activity[]
  knowledge?: Knowledge
}

export type Rules = {
  sharing: number
  mutation: number
  authority: number
  maxHops: number
  evolution: Evolution
}

export type RulesPatch = Partial<Omit<Rules, 'evolution'>> & { evolution?: EvolutionPatch }

export type Traits = Record<
  'extraversion' | 'skepticism' | 'conformity' | 'honesty' | 'emotion' | 'memory' | 'interest',
  number
>
export type Relation = {
  to: number
  kind: '朋友' | '陌生人' | '敌对'
  trust: number
  initialTrust: number
  authority: number
}
export type Action = 'forward' | 'edit' | 'hide' | 'doubt' | 'stop'
export type Trial = { kind: 'doubt' | 'sharing' | 'mutation'; probability: number; draw: number }
export type Evidence = {
  trust: number | null
  authority: number | null
  conflict: boolean
  keepPrior: boolean
  trials: Trial[]
  evolution?: Selection
  archived?: true
}
export type Memory = {
  message: number
  confidence: number
  lastTick: number
  action: Action
  heard: number
}
export type Resident = {
  id: number
  name: string
  role: string
  tags: string[]
  position: [number, number]
  traits: Traits
  mood: number
  relations: Relation[]
  inbox: number[]
  agenda?: Activity[]
  beliefs: Record<number, Memory>
}

export type Topic = Content & { id: number; tick: number; source: number }
export type Message = Content & {
  id: number
  topic: number
  tick: number
  from: number
  to: number
  hop: number
  chain: number[]
  parent: number | null
  mutation: Mutation | null
}

export type Entry = {
  tick: number
  topic: number
  actor: number
  action: Action | 'inject'
  inputs: number[]
  selected: number
  outputs: number[]
  reason: string
  confidence: number
  mood: number
  trustDelta: number
  model: boolean
  evidence?: Evidence
}

export type Proposal = { content: Content; reason: string; raw?: string } | null
export type ModelRecord = { tick: number; actor: number; topic: number; output: Proposal }
export type ArchivedEdit = {
  kind: 'archive'
  tick: number
  actor: number
  topic: number
  mutation: Mutation
  content: Content
}
export type Command =
  | { kind: 'inject'; tick: number; content: Content; source: number }
  | { kind: 'rules'; tick: number; rules: Rules }
  | ({ kind: 'model' } & ModelRecord)
  | ArchivedEdit

export type Branch = { name: string; parent: string | null; forkTick: number }
export type World = {
  format: 'jushuo/2' | 'jushuo/3'
  config: Config
  rules: Rules
  branch: Branch
  tick: number
  residents: Resident[]
  topics: Topic[]
  messages: Message[]
  log: Entry[]
  commands: Command[]
}
