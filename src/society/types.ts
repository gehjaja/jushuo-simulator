import type { Traits } from '../core/types.ts'

export type Scene =
  'morning' | 'ballot' | 'party' | 'witness' | 'liar' | 'erasure' | 'babel' | 'utopia' | 'custom'
export type Mechanism = 'coordination' | 'vote' | 'join' | 'meaning' | 'commons'
export type Prompt = { id: number; claim: string; yes: string; no: string; mechanism: Mechanism }
export type IssueInput = { claim: string; yes: string; no: string; truth: boolean; fact: string }
export type Issue = IssueInput & {
  id: number
  mechanism: Mechanism
  opened: number
  onFile: boolean
  erased: number | null
}
export type Policy = {
  peerEvidence?: 'both' | 'speech' | 'actions' | 'none'
  pressure: number
  sharing: number
  checking: number
  mutation: number
  capacity: number
  resources: number
  open: boolean
  institution: boolean
  countVoices: boolean
}
export type Config = {
  scenario: Scene
  seed: number
  population: number
  density: number
  duration: number
  rules: Policy
  custom?: IssueInput
  firstSpeaker: number
  audience?: 'neighbors' | 'all'
}
export type Settings = Partial<Omit<Config, 'rules'>> & { rules?: Partial<Policy> }
export type Side = 1 | -1 | 0
export type Kind = 'claim' | 'share' | 'edit' | 'challenge' | 'check' | 'public' | 'agency' | 'lost'
// Omission preserves the transferable signature of a V2.0 receipt.
export type Transfer = 'private' | 'oral'
export type Check = { topic: number; message: number | null; transfer?: Transfer }
export type Reading = {
  id: number
  from: number
  topic: number
  tick: number
  kind: Kind
  side: Side
  text: string
  source: number | null
  hop: number
  quality: number
  signed: boolean
  transfer?: Transfer
  asOf?: number
}
export type Transmission = Reading & {
  to: number[]
  parent: number | null
  root: number
  origin: number | null
  reference: number | null
  change: string
}
export type Review = {
  message: number
  actor: number
  tick: number
  credibility: number
  reaction: '支持' | '质疑' | '存疑' | '核实' | '证伪' | '缺档'
  proof?: number
}
export type Signal = { topic: number; from: number; act: boolean; term: number | null }
export type Contact = {
  id: number
  name: string
  trust: number
  initial: number
  kind: '朋友' | '陌生人' | '敌对'
  allied: boolean
  excluded: boolean
  affinity: number
  interest: string
  prestige: number
}
export type Mind = {
  prompt: Prompt
  belief: number
  expectation: number
  act: boolean
  reason: string
  voices: number
  sources: number
  assumed: number
  heard: number
  term: number | null
  desire: number
  used: number[]
  sent: number[]
  lastCheck: number
  peerCount: number
  score: number
  threshold: number
}
export type Citizen = {
  id: number
  name: string
  role: string
  traits: Traits
  mood: number
  position: [number, number]
  interest: string
  neighborhood: '东区' | '西区'
  contacts: Contact[]
  inbox: Reading[]
  memory: Reading[]
  signals: Signal[]
  minds: Mind[]
  organization: number | null
  roster: number[]
  barred: number[]
  delegate: number | null
  endorse: number[]
  penalties: number[]
}
export type Speech = {
  topic: number
  parent: number | null
  kind: 'claim' | 'share' | 'edit' | 'challenge'
  side: Side
  to: number[]
  text: string
  quality: number
  change: string
  cite: boolean
}
export type PlayerMove = {
  topic: number
  act?: boolean
  talk: 'silent' | 'assert' | 'relay' | 'challenge' | 'check' | 'auto'
  to?: number
  side?: 1 | -1
  message?: number
  transfer?: Transfer
  text?: string
}
export type Mode = { role: 'observer' } | { role: 'god' } | { role: 'resident'; id: number }
export type Operation =
  | { type: 'rules'; patch: Partial<Policy> }
  | { type: 'introduce'; issue: IssueInput; from: number; side: 1 | -1; audience: 'neighbors' | 'all' }
  | { type: 'speak'; topic: number; from: number; side: 1 | -1; text: string; audience: 'neighbors' | 'all' }
  | { type: 'publish'; topic: number }
  | { type: 'erase'; topic: number }
  | { type: 'move'; actor: number; move: PlayerMove }
export type Command = { tick: number; op: Operation }
export type Organization = {
  id: number
  name: string
  members: number[]
  barred: number[]
  leader: number
  created: number
  interest: string
}
export type SocialKind =
  | '结盟'
  | '解盟'
  | '排斥'
  | '集体排斥'
  | '解除排斥'
  | '接纳'
  | '背叛'
  | '交友'
  | '敌对'
  | '和解'
  | '成立'
  | '合并'
  | '分裂'
  | '解散'
  | '换届'
  | '成员变化'
  | '干预'
  | '查证'
  | '档案删除'
  | '居民行动'
export type SocialEvent = {
  tick: number
  kind: SocialKind
  text: string
  actor?: number
  other?: number
  topic?: number
  group?: number
}
export type Frame = {
  tick: number
  topic: number
  truth: boolean
  know: number
  affirm: number
  acting: number
  doubtingAction: number
  falseAction: number
  belief: number
  expectation: number
  wrongMajority: number
  forgotten: number
  meanTrust: number
  leaders: { id: number; votes: number }[]
  alliances: number
  excluded: number
  groupExclusions: number
  groups: number
  conflicts: number
  receipts: number
  origins: number
  controversy: number
  meaningGap: number
  stock: number
  quorum: number
  people: { belief: number; expectation: number; act: boolean; known: boolean }[]
}
export type Book = { format: 'jushuo-society/2'; config: Config; tick: number; commands: Command[] }
export type Society = Book & {
  rules: Policy
  issues: Issue[]
  people: Citizen[]
  messages: Transmission[]
  reviews: Review[]
  groups: Organization[]
  nextGroup: number
  events: SocialEvent[]
  timeline: Frame[]
  pending: Record<number, PlayerMove>
}
