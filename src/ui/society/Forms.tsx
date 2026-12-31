import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Boxes,
  Check,
  FileQuestion,
  Languages,
  ListChecks,
  Megaphone,
  Moon,
  Plus,
  Radio,
  ScrollText,
  ScanSearch,
  Settings2,
  ShieldAlert,
  Sparkles,
  UsersRound,
  Vote,
} from 'lucide-react'
import { createSociety } from '../../society/engine.ts'
import { residentName } from '../../core/world.ts'
import { issueInput, localOpening, sceneIds, scenarios, signalLabels } from '../../society/scenarios.ts'
import type { IssueInput, Mode, Operation, Policy, Scene, Society } from '../../society/types.ts'
import { Avatar } from '../Avatar.tsx'
import { Action, Message, pc, roles } from './controls.tsx'

export const sceneIcons = {
  morning: Moon,
  ballot: Vote,
  party: UsersRound,
  witness: BookOpen,
  liar: ShieldAlert,
  erasure: ScrollText,
  babel: Languages,
  utopia: Boxes,
  custom: Plus,
}
const colors = [
  '#684bdd',
  '#4971ba',
  '#1d8575',
  '#c75a1f',
  '#ba4775',
  '#735aab',
  '#3c71bb',
  '#218367',
  '#6a44d7',
]
export function ChooseRole({
  w,
  initial,
  person,
  enter,
}: {
  w: Society
  initial: Mode['role']
  person: number
  enter: (mode: Mode) => void
}) {
  const [selected, select] = useState(initial)
  const [id, choose] = useState(person)
  const p = w.people[id]
  return (
    <div className="sx-stack sx-pad sx-form">
      {(Object.keys(roles) as Mode['role'][]).map((key) => {
        const { icon: Glyph, name, hint } = roles[key]
        return (
          <button key={key} className="sx-option" onClick={() => select(key)} aria-pressed={selected === key}>
            <i>
              <Glyph size={21} />
            </i>
            <span>
              <b>{name}</b>
              <small>{hint}</small>
            </span>
            {selected === key && <Check size={18} />}
          </button>
        )
      })}
      {selected === 'resident' && (
        <>
          <label>
            扮演居民
            <select value={id} onChange={(e) => choose(+e.target.value)}>
              {w.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.role}
                </option>
              ))}
            </select>
          </label>
          <div className="sx-line">
            <div className="sx-bio">
              <Avatar id={id} size={38} />
              <span>
                <b>{p.name}</b>
                <small>
                  {p.neighborhood} · {p.contacts.length} 位联系人
                </small>
              </span>
            </div>
            <small>可主动结束扮演</small>
          </div>
        </>
      )}
      <Action
        solid
        icon={ArrowRight}
        onClick={() => enter(selected === 'resident' ? { role: selected, id } : { role: selected })}
      >
        进入{roles[selected].name}模式
      </Action>
    </div>
  )
}
function TopicFields({ initial }: { initial?: IssueInput }) {
  return (
    <div className="sx-stack">
      <label>
        待判断的说法
        <input
          required
          name="claim"
          maxLength={160}
          defaultValue={initial?.claim}
          placeholder="例如，明天渡轮停航"
        />
      </label>
      <div className="sx-grid2">
        <label>
          实际真伪
          <select name="truth" defaultValue={initial?.truth ? 'yes' : 'no'}>
            <option value="no">说法不实</option>
            <option value="yes">说法属实</option>
          </select>
        </label>
        <label>
          客观记录
          <input
            required
            name="fact"
            maxLength={240}
            defaultValue={initial?.fact}
            placeholder="例如，渡轮按原班次运行"
          />
        </label>
      </div>
      <div className="sx-grid2">
        <label>
          相信时的行动
          <input
            required
            name="yes"
            maxLength={20}
            defaultValue={initial?.yes}
            placeholder="例如，改走公路"
          />
        </label>
        <label>
          另一个行动
          <input required name="no" maxLength={20} defaultValue={initial?.no} placeholder="例如，按时乘船" />
        </label>
      </div>
    </div>
  )
}
function readTopic(data: FormData) {
  const get = (key: string) => String(data.get(key) ?? '')
  return issueInput({
    claim: get('claim'),
    yes: get('yes'),
    no: get('no'),
    fact: get('fact'),
    truth: get('truth') === 'yes',
  })
}
export function Gallery({
  world,
  create,
  example,
  volunteer,
  compareLocal,
  inquire,
}: {
  world: Society
  create: (w: Society, mode: Mode) => void
  example: () => void
  volunteer: () => void
  compareLocal: () => void
  inquire: () => void
}) {
  const [scene, set] = useState<Scene>(world.config.scenario)
  const [error, warn] = useState('')
  const [size, setSize] = useState(String(world.config.population))
  const [mode, select] = useState<Mode['role']>('observer')
  const people = Array.from({ length: Math.max(1, Math.min(60, Number(size) || 1)) }, (_, id) => (
    <option key={id} value={id}>
      {residentName(id)}
    </option>
  ))
  const s = scenarios[scene]
  function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    try {
      create(
        createSociety({
          scenario: scene,
          seed: Number(d.get('seed')),
          population: Number(size),
          density: Number(d.get('density')) / 100,
          firstSpeaker: Number(d.get('speaker')),
          duration: Number(d.get('duration')),
          ...(d.get('audience') === 'neighbors' ? { audience: 'neighbors' } : {}),
          ...(scene === 'custom' ? { custom: readTopic(d) } : {}),
        }),
        mode === 'resident' ? { role: 'resident', id: Number(d.get('actor')) } : { role: mode },
      )
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <form className="sx-pad sx-stack sx-form" onSubmit={start}>
      <div className="sx-gallery">
        {sceneIds.map((key, i) => {
          const card = scenarios[key],
            Glyph = sceneIcons[key]
          return (
            <button
              type="button"
              key={key}
              aria-pressed={key === scene}
              onClick={() => {
                set(key)
                warn('')
              }}
            >
              <Glyph size={20} color={colors[i]} />
              <span>
                <b>{card.title}</b>
                <small>{card.theme}</small>
              </span>
            </button>
          )
        })}
      </div>
      <Message>{s.description}</Message>
      {scene === 'custom' && <TopicFields initial={world.config.custom ?? scenarios.custom} />}
      <div className="sx-grid2">
        <label>
          随机种子
          <input
            type="number"
            required
            min={0}
            max={4294967295}
            name="seed"
            defaultValue={world.config.seed}
          />
        </label>
        <label>
          人口数量
          <input
            type="number"
            min={6}
            max={60}
            required
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
        </label>
        <label>
          初始关系密度（%）
          <input
            type="number"
            min={0}
            max={100}
            step="any"
            required
            name="density"
            defaultValue={+(world.config.density * 100).toFixed(4)}
          />
        </label>
        <label>
          实验步数
          <input
            type="number"
            name="duration"
            min={4}
            max={48}
            required
            defaultValue={world.config.duration}
          />
        </label>
      </div>
      <div className="sx-grid2">
        {scene !== 'babel' && (
          <label>
            {scene === 'witness' ? '掌握排班记录的人' : scene === 'liar' ? '高信誉发言人' : '首位发言人'}
            <select name="speaker" defaultValue={world.config.firstSpeaker}>
              {people}
            </select>
          </label>
        )}
        {localOpening(scene) && (
          <label>
            首发范围
            <select name="audience" defaultValue={world.config.audience ?? 'all'}>
              <option value="all">所有居民</option>
              <option value="neighbors">仅发言人及其联系人</option>
            </select>
          </label>
        )}
        <label>
          进入身份
          <select value={mode} onChange={(e) => select(e.target.value as Mode['role'])}>
            <option value="observer">观察者</option>
            <option value="god">神明</option>
            <option value="resident">居民</option>
          </select>
        </label>
        {mode === 'resident' && (
          <label>
            扮演居民<select name="actor">{people}</select>
          </label>
        )}
      </div>
      {mode === 'resident' && <small>直接进入个人收件箱，隐藏其他居民的判断和客观记录。</small>}
      {error && <Message error>{error}</Message>}
      <button type="submit" className="sx-btn is-solid">
        <Sparkles size={17} />
        创建实验
      </button>
      <div className="sx-line sx-wrap-row">
        <small>可回放示例</small>
        <button type="button" className="sx-link" onClick={inquire}>
          <ScanSearch size={16} />
          一人查证示例
        </button>
        <button type="button" className="sx-link" onClick={compareLocal}>
          <Radio size={16} />
          局部首发对照
        </button>
        <button type="button" className="sx-link" onClick={example}>
          <FileQuestion size={16} />
          五人同源转述
        </button>
        <button type="button" className="sx-link" onClick={volunteer}>
          <UsersRound size={16} />
          一人先报名
        </button>
      </div>
    </form>
  )
}
const ruleLabels = [
  ['pressure', '社会压力', '私人判断之外，调节观察到的群体选择对协调、投票与报名的影响。'],
  ['sharing', '自动转述倾向', '会再受外向程度、情绪与消息类型影响。'],
  ['mutation', '自动改写倾向', '改写可能反转说法、夸大共识或添加传闻限定。'],
  ['checking', '自主查证倾向', '受怀疑程度影响，自动查证至少间隔 3 步。'],
] as const
export function Rules({ initial, update }: { initial: Policy; update: (patch: Partial<Policy>) => void }) {
  const [draft, set] = useState(initial)
  const patch = Object.fromEntries(
    Object.entries(draft).filter(
      ([k, v]) =>
        v !== (k === 'peerEvidence' ? (initial.peerEvidence ?? 'both') : initial[k as keyof Policy]),
    ),
  )
  function toggle(key: 'open' | 'institution' | 'countVoices', title: string, text: string) {
    return (
      <label className="sx-toggle">
        <input
          type="checkbox"
          checked={draft[key]}
          onChange={(e) => set({ ...draft, [key]: e.target.checked })}
        />
        <span>
          {title}
          <small>{text}</small>
        </span>
      </label>
    )
  }
  return (
    <form
      className="sx-form sx-stack"
      onSubmit={(e) => {
        e.preventDefault()
        update(patch)
      }}
    >
      {ruleLabels.map(([key, name, hint]) => (
        <label key={key}>
          <span className="sx-line">
            {name}
            <b>{pc(draft[key], 1)}</b>
          </span>
          <input
            type="range"
            aria-label={name}
            min={0}
            max={1}
            step={0.005}
            value={draft[key]}
            onChange={(e) => set({ ...draft, [key]: +e.target.value })}
          />
          <small>{hint}</small>
        </label>
      ))}
      <div className="sx-grid2">
        <label>
          记忆容量（条）
          <input
            required
            type="number"
            min={1}
            max={30}
            value={draft.capacity || ''}
            onChange={(e) => set({ ...draft, capacity: +e.target.value })}
          />
        </label>
        <label>
          人均物资（份）
          <input
            required
            type="number"
            min={0}
            max={3}
            step="any"
            defaultValue={draft.resources}
            onChange={(e) => set({ ...draft, resources: +e.target.value })}
          />
        </label>
      </div>
      <small>缩小容量会淘汰旧消息。人均物资会影响乌托邦的实际供应和资源分配决策。</small>
      <label>
        群体预期依据
        <select
          aria-label="群体预期依据"
          value={draft.peerEvidence ?? 'both'}
          onChange={(e) => set({ ...draft, peerEvidence: e.target.value as Policy['peerEvidence'] })}
        >
          {Object.entries(signalLabels).map(([value, title]) => (
            <option value={value} key={value}>
              {title}
            </option>
          ))}
        </select>
        <small>只改变居民如何估计他人的信念。仍然收信、核实和观察邻居，旧预期逐步衰减。</small>
      </label>
      {toggle('open', '信息公开', '公开现存原始记录，每 3 步刷新，报名表每步刷新。')}
      {toggle('institution', '引入核验机构', '每 3 步给约 12% 的受提名者发放核验回执。')}
      {toggle('countVoices', '按转述人数采信', '每个发言者算一份口头证据，可能重复计算同一来源。')}
      <button type="submit" disabled={!Object.keys(patch).length} className="sx-btn is-solid">
        应用规则
      </button>
    </form>
  )
}
export function Intervention({
  w,
  topic,
  act,
  history,
}: {
  w: Society
  topic: number
  act: (op: Operation) => void
  history: boolean
}) {
  const [page, change] = useState(0)
  const [error, warn] = useState('')
  const [erasing, erase] = useState(false)
  const issue = w.issues[topic]
  function perform(fn: () => Operation) {
    try {
      act(fn())
    } catch (e) {
      warn((e as Error).message)
    }
  }
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const from = Number(data.get('from'))
    const side = data.get('side') === '1' ? 1 : -1
    const audience = data.get('audience') === 'all' ? 'all' : 'neighbors'
    if (page === 1) perform(() => ({ type: 'introduce', from, side, audience, issue: readTopic(data) }))
    else perform(() => ({ type: 'speak', topic, from, side, audience, text: String(data.get('text')) }))
  }
  return (
    <div className="sx-pad sx-stack">
      <div className="sx-segment sx-tabs">
        {['规则', '新事件', '新说法', '档案'].map((t, i) => {
          const Glyph = [Settings2, Radio, Megaphone, BookMarked][i]
          return (
            <button
              key={i}
              onClick={() => {
                change(i)
                warn('')
                erase(false)
              }}
              aria-pressed={page === i}
            >
              <Glyph size={15} />
              {t}
            </button>
          )
        })}
      </div>
      {history && <Message>从回看时刻干预会另存原有进度。</Message>}
      {error && <Message error>{error}</Message>}
      {page === 0 && (
        <Rules initial={w.rules} update={(patch) => perform(() => ({ type: 'rules', patch }))} />
      )}
      {(page === 1 || page === 2) && (
        <form className="sx-stack sx-form" onSubmit={send} key={page}>
          {page === 1 ? (
            <TopicFields />
          ) : (
            <>
              <Message>当前议题为“{issue.claim}”</Message>
              <label>
                消息内容
                <textarea name="text" required maxLength={160} defaultValue={issue.claim} />
              </label>
            </>
          )}
          <label>
            发言的居民
            <select name="from">
              {w.people.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name} · {p.role}
                </option>
              ))}
            </select>
          </label>
          <div className="sx-grid2">
            <label>
              首发立场
              <select name="side">
                <option value="1">支持该说法</option>
                <option value="-1">反对该说法</option>
              </select>
            </label>
            <label>
              发送范围
              <select name="audience">
                <option value="all">全体居民</option>
                <option value="neighbors">自己和联系人</option>
              </select>
            </label>
          </div>
          <small>居民只能从自己的收件箱接触说法。系统按指定的立场计分，不会从文本猜测立场。</small>
          <button type="submit" className="sx-btn is-solid">
            {page === 1 ? '投放事件' : '发送新说法'}
          </button>
        </form>
      )}
      {page === 3 && (
        <>
          <h3>
            <ListChecks size={17} />
            当前议题
          </h3>
          <b>{issue.claim}</b>
          <Message>{issue.fact}</Message>
          <Action
            solid
            icon={BookMarked}
            disabled={!issue.onFile}
            onClick={() => perform(() => ({ type: 'publish', topic }))}
          >
            向全体公开一次
          </Action>
          <small>
            删除后无法查阅或恢复原始记录。已有记忆与后续转述保留，来源与核验签名消失。实验者仍能从外部时间线回放。
          </small>
          {!erasing ? (
            <Action disabled={!issue.onFile} onClick={() => erase(true)}>
              删除原始记录
            </Action>
          ) : (
            <div className="sx-grid2">
              <Action onClick={() => erase(false)}>取消</Action>
              <Action onClick={() => perform(() => ({ type: 'erase', topic }))} other="is-danger">
                确认删除档案
              </Action>
            </div>
          )}
        </>
      )}
    </div>
  )
}
