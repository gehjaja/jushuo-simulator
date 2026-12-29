import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronRight, GraduationCap, House, Radio, GitBranch, RotateCcw, Check, Info } from 'lucide-react'
import { campus, campusText, community, defaults } from '../core/world.ts'
import { fields, parseEvent, type Content, type EventInput, type Slots } from '../core/content.ts'
import { replay } from '../core/snapshot.ts'
import { localTime } from '../lab.ts'
import type { World, Config, Rules } from '../core/types.ts'
import { ruleLabel, ruleNames, Select, tickText } from './common.tsx'
import { Avatar } from './Avatar.tsx'
import { AgendaEditor, EvolutionEditor } from './Evolution.tsx'
import { AudienceEditor, trimAudience } from './Audience.tsx'

type Close = { close: () => void }

function Form({
  children,
  close,
  submit,
  action,
  disabled,
}: Close & {
  children: ReactNode
  submit: () => void
  action: string
  disabled?: boolean
}) {
  const [error, setError] = useState('')
  function apply(e: FormEvent) {
    e.preventDefault()
    try {
      submit()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : '请检查填写的内容')
    }
  }
  return (
    <form onSubmit={apply}>
      <div className="form-body">
        {children}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
      <footer>
        <button type="button" className="btn" onClick={close}>
          取消
        </button>
        <button className="btn primary" disabled={disabled}>
          {action}
        </button>
      </footer>
    </form>
  )
}

export function WorldForm({ submit, close }: Close & { submit: (c: Config, example: boolean) => void }) {
  const [config, setConfig] = useState(campus)
  const [example, setExample] = useState(false)
  const field = (
    key: 'population' | 'seed' | 'duration' | 'minutesPerTick',
    label: string,
    min: number,
    max: number,
  ) => (
    <label>
      {label}
      <input
        type="number"
        aria-label={label}
        required
        min={min}
        max={max}
        value={config[key] === -1 ? '' : config[key]}
        onChange={(e) => setConfig({ ...config, [key]: e.target.value === '' ? -1 : +e.target.value })}
      />
    </label>
  )
  return (
    <Form close={close} submit={() => submit(trimAudience(config), example)} action="创建世界">
      <div className="templates">
        {[campus, community].map((c) => {
          const Icon = c.template === 'campus' ? GraduationCap : House
          return (
            <button
              type="button"
              key={c.template}
              aria-pressed={config.template === c.template}
              onClick={() => {
                setConfig(c)
                setExample(false)
              }}
            >
              <Icon size={22} />
              <span>
                {c.template === 'campus' ? '校园' : '社区'}模板
                <small>
                  {c.population} 人 · 关系密度 {Math.round(c.density * 100)}%
                </small>
              </span>
              {config.template === c.template && <Check size={16} />}
            </button>
          )
        })}
      </div>
      <label>
        世界名称
        <input
          value={config.name}
          onChange={(e) => setConfig({ ...config, name: e.target.value })}
          maxLength={24}
          required
        />
      </label>
      <div className="form-grid">
        {field('population', '居民人数', 2, 120)}
        {field('seed', '随机种子', 0, 4294967295)}
      </div>
      <label className="range-field">
        <span>
          初始关系密度 <b>{Math.round(config.density * 100)}%</b>
        </span>
        <input
          type="range"
          aria-label="初始关系密度"
          value={Math.round(config.density * 100)}
          min="0"
          max="100"
          onChange={(e) => setConfig({ ...config, density: +e.target.value / 100 })}
        />
      </label>
      <div className="form-grid time-grid">
        <label>
          起始时刻
          <input
            required
            type="time"
            value={config.startTime}
            onChange={(e) => setConfig({ ...config, startTime: e.target.value })}
          />
        </label>
        {field('duration', '总步数', 1, 120)}
        {field('minutesPerTick', '每步分钟数', 1, 60)}
      </div>
      <p className="note">预计结束于 {localTime(config, config.duration)}</p>
      {config.template === 'campus' && (
        <label className="checkbox">
          <input type="checkbox" checked={example} onChange={(e) => setExample(e.target.checked)} />
          同时投放天文社关灯事件
        </label>
      )}
      <AgendaEditor
        items={config.agenda}
        change={(agenda, removed) => {
          let knowledge = agenda.length ? config.knowledge : undefined
          if (knowledge?.mode === 'manual') {
            const lists = knowledge.audiences.filter((_, i) => i !== removed)
            knowledge = { mode: 'manual', audiences: agenda.map((_, i) => lists[i] ?? []) }
          }
          setConfig({ ...config, agenda, knowledge })
        }}
      >
        <AudienceEditor config={config} change={(knowledge) => setConfig({ ...config, knowledge })} />
      </AgendaEditor>
    </Form>
  )
}

const hints: Record<Exclude<keyof Rules, 'evolution'>, string> = {
  sharing: '外向、情绪活跃或更信任来源的居民更愿意传播。',
  mutation: '控制转述者改写的基础概率，诚实程度高时更低。',
  authority: '消息来源的权威印象对从众者可信度判断的影响。',
  maxHops: '达到跳数上限后只接收，不再转发。',
}
function Sliders({ rules, change }: { rules: Rules; change: (rules: Rules) => void }) {
  return (
    <div className="sliders">
      {(Object.keys(hints) as (keyof typeof hints)[]).map((key) => {
        const integer = key === 'maxHops'
        return (
          <label className="range-field" key={key}>
            <span>
              {ruleNames[key]} <b>{ruleLabel(key, rules)}</b>
            </span>
            <input
              aria-label={ruleNames[key]}
              type="range"
              min={integer ? 1 : 0}
              max={integer ? 20 : 100}
              value={integer ? rules[key] : Math.round(100 * rules[key])}
              onChange={(e) => change({ ...rules, [key]: +e.target.value / (integer ? 1 : 100) })}
            />
            <small>{hints[key]}</small>
          </label>
        )
      })}
      <EvolutionEditor value={rules.evolution} change={(evolution) => change({ ...rules, evolution })} />
    </div>
  )
}

export function RulesForm({
  world,
  close,
  submit,
  history,
}: Close & { world: World; submit: (r: Rules) => void; history: boolean }) {
  const [rules, setRules] = useState(world.rules)
  return (
    <Form action="应用规则" close={close} submit={() => submit(rules)}>
      <p className="callout">
        <Info size={16} />
        {history
          ? '正在回看历史，应用规则将创建新分支，原时间线会保留。'
          : '从下一步生效。已收发的消息和历史决策保持不变。'}
      </p>
      <Sliders rules={rules} change={setRules} />
      <button type="button" className="text-btn accent" onClick={() => setRules(defaults)}>
        <RotateCcw />
        恢复默认规则
      </button>
    </Form>
  )
}

export function ForkForm({
  head,
  tick,
  initialName,
  close,
  submit,
}: Close & {
  head: World
  tick: number
  initialName: string
  submit: (cursor: number, name: string, patch: Partial<Rules>) => void
}) {
  const [name, setName] = useState(initialName)
  const [cursor, setCursor] = useState(tick)
  const [patch, setPatch] = useState<Partial<Rules>>({})
  const initial = useMemo(() => replay(head, cursor).rules, [head, cursor])
  return (
    <Form close={close} action="创建分支" submit={() => submit(cursor, name, patch)}>
      <p className="callout">
        <GitBranch size={16} />
        从「{head.branch.name}」克隆。保留相同种子和所选时刻的全部记忆。
      </p>
      <label>
        分支名称
        <input required maxLength={24} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="range-field">
        <span>
          克隆时刻
          <b>
            {tickText(cursor)} · {localTime(head.config, cursor)}
          </b>
        </span>
        <input
          aria-label="克隆时刻"
          type="range"
          min={0}
          max={head.tick}
          value={cursor}
          onChange={(e) => {
            setCursor(+e.target.value)
            setPatch({})
          }}
        />
        <small>起点 T+00 至 {tickText(head.tick)}。切换时刻会载入该步的规则。</small>
      </label>
      <Sliders
        rules={{ ...initial, ...patch }}
        change={(r) =>
          setPatch(Object.fromEntries(Object.entries(r).filter(([k, v]) => initial[k as keyof Rules] !== v)))
        }
      />
    </Form>
  )
}

export const slotNames = {
  event: '事件',
  time: '时间',
  location: '地点',
  impact: '影响',
  modifiers: '修饰词',
}

export function SlotTable({ content, original }: { content: Slots; original?: Slots }) {
  return (
    <dl className="slot-table">
      {([...fields, 'modifiers'] as const).map((key) => (
        <div
          key={key}
          className={original && String(original[key]) !== String(content[key]) ? 'changed' : ''}
        >
          <dt>{slotNames[key]}</dt>
          <dd>{key === 'modifiers' ? content.modifiers.join('、') || '无' : content[key]}</dd>
        </div>
      ))}
    </dl>
  )
}

const blank = { event: '', time: '', location: '', impact: '', modifiers: '' }
export function InjectForm({
  world,
  close,
  submit,
  history,
}: Close & { world: World; submit: (input: EventInput, source: number) => void; history: boolean }) {
  const [structured, setStructured] = useState(false)
  const [corrections, setCorrections] = useState<Partial<typeof blank>>({})
  const [text, setText] = useState('')
  const [source, setSource] = useState(0)
  const parsed = text.trim() ? parseEvent(text, world.residents[source].agenda) : null
  const values = {
    ...(parsed ? { ...parsed, modifiers: parsed.modifiers.join('、') } : blank),
    ...corrections,
  }
  function changeNatural(raw: string) {
    setText(raw)
    setCorrections({})
  }
  function send() {
    const input = structured
      ? {
          event: values.event,
          time: values.time,
          location: values.location,
          impact: values.impact,
          modifiers: values.modifiers
            .split(/[，、,]/)
            .map((v) => v.trim())
            .filter(Boolean),
          text: text.trim() || undefined,
        }
      : text
    submit(input, source)
  }
  return (
    <Form close={close} action="确认投放" submit={send}>
      {history && (
        <p className="callout">
          <Info size={16} />
          在历史时刻投放将自动创建新分支。
        </p>
      )}
      <div className="segmented form-tabs">
        <button type="button" aria-pressed={!structured} onClick={() => setStructured(false)}>
          自然语言
        </button>
        <button type="button" aria-pressed={structured} onClick={() => setStructured(true)}>
          结构化
        </button>
      </div>
      {!structured ? (
        <>
          <label>
            事件原文
            <textarea
              required
              aria-label="事件原文"
              placeholder={campusText}
              maxLength={500}
              value={text}
              onChange={(e) => changeNatural(e.target.value)}
            />
          </label>
          <button type="button" className="text-btn accent" onClick={() => changeNatural(campusText)}>
            填入天文社示例
          </button>
          {parsed && (
            <div className="subpanel">
              <h3>槽位预览</h3>
              <SlotTable content={parsed} />
              <p className="note">
                按关键词和标点解析
                {world.residents[source].agenda?.length ? '，也会识别事件源已知日程中的时间和场地' : ''}
                。可切换到结构化模式修正。
              </p>
            </div>
          )}
        </>
      ) : (
        <>
          {fields.map((key) => (
            <label key={key}>
              {slotNames[key]}
              <input
                aria-label={slotNames[key]}
                required
                maxLength={500}
                value={values[key]}
                onChange={(e) => setCorrections({ ...corrections, [key]: e.target.value })}
              />
            </label>
          ))}
          <label>
            修饰词
            <input
              placeholder="可选，多个修饰词用逗号分隔"
              value={values.modifiers}
              onChange={(e) => setCorrections({ ...corrections, modifiers: e.target.value })}
            />
          </label>
          <label>
            事件原文（选填）
            <input
              placeholder="留空则根据槽位生成"
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        </>
      )}
      <label>
        事件源 · {localTime(world.config, world.tick)}
        <Select label="事件源" value={source} onChange={(s) => setSource(+s)}>
          {world.residents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.role}
            </option>
          ))}
        </Select>
      </label>
    </Form>
  )
}

export function EventDetails({
  world,
  topic,
  select,
}: {
  world: World
  topic: number
  select: (topic: number) => void
}) {
  const event: Content & { source: number; tick: number } = world.topics[topic]
  return (
    <div className="panel-body">
      <p className="byline">
        <Avatar size={27} id={event.source} />
        {world.residents[event.source].name} · {tickText(event.tick)} · {localTime(world.config, event.tick)}
      </p>
      <p className="quote">{event.text}</p>
      <SlotTable content={event} />
      {world.topics.length > 1 && (
        <>
          <h3>切换观察事件</h3>
          {world.topics.map((t) => (
            <button
              key={t.id}
              className="menu-row"
              aria-current={topic === t.id}
              onClick={() => select(t.id)}
            >
              <Radio size={16} />
              <span>{t.text}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </>
      )}
    </div>
  )
}
