import { useRef, useState, type ReactNode } from 'react'
import { CalendarDays, ChevronDown, Download, FileUp, Plus, Shuffle, Trash2 } from 'lucide-react'
import {
  evolution,
  operatorNames,
  operators,
  type Activity,
  type Evolution,
  type Substitution,
  type Operator,
} from '../core/evolution.ts'
import { fields } from '../core/content.ts'
import { exampleAgenda } from '../conditions.ts'
import { IconButton, saveFile, Select } from './common.tsx'

const hints: Record<Operator, string> = {
  scope: '由部分扩大到整体',
  consequence: '由场地中断联想到日程',
  time: '把日期说成另一天',
  place: '模糊具体场地',
  omit: '删去影响槽位',
  qualify: '添加一个修饰词',
  assert: '删除推测或计划措辞',
}
const names = { time: '活动时间', venue: '场地', organizer: '组织者', activity: '活动名称' }
const slotLabels = { event: '事件', time: '时间', location: '地点', impact: '影响' }
const split = (v: string) => v.split(/[，、,]/u)

export function AgendaEditor({
  items = [],
  change,
  children,
}: {
  items?: Activity[]
  change: (v: Activity[], removed?: number) => void
  children?: ReactNode
}) {
  return (
    <details className="rule-editor">
      <summary>
        <CalendarDays size={16} />
        <b>公开日程</b>
        <small>{items.length ? items.length + ' 项' : '可选'}</small>
        <ChevronDown size={16} />
      </summary>
      <div className="edit-content">
        <p className="note">
          日程只写入知情居民的初始记忆。时间文字要与消息一致，场地要与消息地点相同或位于其开头。
        </p>
        {items.length > 0 && children}
        {items.map((row, i) => (
          <div className="edit-box" key={i}>
            <div className="edit-controls">
              <strong>活动 {i + 1}</strong>
              <IconButton
                title={'移除活动 ' + (i + 1)}
                icon={Trash2}
                onClick={() =>
                  change(
                    items.filter((_, j) => j !== i),
                    i,
                  )
                }
              />
            </div>
            <div className="form-grid">
              {(Object.keys(names) as (keyof Activity)[]).map((k) => (
                <label key={k}>
                  {names[k]}
                  <input
                    aria-label={names[k] + ' ' + (i + 1)}
                    required
                    maxLength={k === 'organizer' ? 48 : 80}
                    value={row[k]}
                    onChange={(e) =>
                      change(items.map((r, j) => (i === j ? { ...r, [k]: e.target.value } : r)))
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="edit-controls">
          <button
            type="button"
            className="text-btn accent"
            disabled={items.length >= 32}
            onClick={() => change([...items, { time: '', venue: '', organizer: '', activity: '' }])}
          >
            <Plus />
            添加活动
          </button>
          {!items.length ? (
            <button type="button" className="text-btn" onClick={() => change(exampleAgenda())}>
              载入校园日程
            </button>
          ) : (
            <button type="button" className="text-btn" onClick={() => change([])}>
              清空日程
            </button>
          )}
        </div>
      </div>
    </details>
  )
}

export function EvolutionEditor({ value, change }: { value: Evolution; change: (v: Evolution) => void }) {
  const [error, setError] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const { weights, substitutions } = value
  const count = operators.filter((k) => weights[k] > 0).length
  const all = (n: number) =>
    change({ ...value, weights: Object.fromEntries(operators.map((k) => [k, n])) as Evolution['weights'] })
  const update = (i: number, patch: Partial<Substitution>) =>
    change({ ...value, substitutions: substitutions.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  function handleError(e: unknown) {
    setError(
      e instanceof SyntaxError
        ? '请选择有效的演化规则 JSON 文件'
        : e instanceof Error
          ? e.message
          : '无法读取规则',
    )
  }
  async function read(file: File) {
    try {
      if (file.size > 256 * 1024) throw new Error('规则文件请控制在 256 KB 以内')
      const raw = JSON.parse(await file.text())
      if (!raw?.weights) throw new Error('请选择包含 weights 的演化规则文件')
      const parsed = evolution(raw)
      change(parsed)
      setError('')
    } catch (e) {
      handleError(e)
    }
    if (ref.current) ref.current.value = ''
  }
  function download() {
    try {
      saveFile(JSON.stringify(evolution(value), null, 2), 'evolution.json')
      setError('')
    } catch (e) {
      handleError(e)
    }
  }
  return (
    <details className="rule-editor">
      <summary>
        <Shuffle size={16} />
        <b>谣言演化规则</b>
        <small>
          {count} 项内置 · {substitutions.length} 项自定义
        </small>
        <ChevronDown size={16} />
      </summary>
      <div className="edit-content">
        <p className="note">
          先由居民决定是否改写，再按适用规则的相对权重抽取一项。权重为 0 即关闭，没有候选时原样转发。
        </p>
        <div className="edit-controls">
          <strong>相对权重 · 0–100</strong>
          <div>
            <button type="button" className="text-btn" onClick={() => all(0)}>
              禁用内置规则
            </button>
            <button type="button" className="text-btn accent" onClick={() => all(1)}>
              全部等权
            </button>
          </div>
        </div>
        <div className="weights">
          {operators.map((k) => (
            <label key={k}>
              <span>
                {operatorNames[k]}
                <small>{hints[k]}</small>
              </span>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                required
                aria-label={operatorNames[k] + '权重'}
                value={weights[k] < 0 ? '' : weights[k]}
                onChange={(e) =>
                  change({
                    ...value,
                    weights: { ...weights, [k]: e.target.value === '' ? -1 : +e.target.value },
                  })
                }
              />
            </label>
          ))}
        </div>
        <label>
          修饰词库
          <input
            value={value.qualifiers.join('、')}
            onChange={(e) => change({ ...value, qualifiers: split(e.target.value) })}
          />
        </label>
        <label>
          可选处置词
          <input
            value={value.responses.join('、')}
            onChange={(e) => change({ ...value, responses: split(e.target.value) })}
          />
        </label>
        <p className="note">
          每组用逗号或顿号分隔，最多 12
          项。后果推断只在大范围中断与已知日程匹配时可用，符合的活动与处置词组合等概率抽取。
        </p>
        <strong>自定义替换</strong>
        <p className="note">在指定槽位逐字匹配，替换所有相同文字。直接写入的说法会标记为自定义改写。</p>
        {substitutions.map((r, i) => (
          <div key={i} className="edit-box">
            <div className="edit-controls">
              <strong>规则 {i + 1}</strong>
              <IconButton
                title={'移除规则 ' + (i + 1)}
                icon={Trash2}
                onClick={() => change({ ...value, substitutions: substitutions.filter((_, j) => i !== j) })}
              />
            </div>
            <label>
              规则名称
              <input
                required
                maxLength={32}
                aria-label={'规则名称 ' + (i + 1)}
                value={r.name}
                onChange={(e) => update(i, { name: e.target.value })}
              />
            </label>
            <div className="form-grid">
              <label>
                槽位
                <Select
                  label={'匹配槽位 ' + (i + 1)}
                  value={r.slot}
                  onChange={(v) => update(i, { slot: v as Substitution['slot'] })}
                >
                  {fields.map((k) => (
                    <option key={k} value={k}>
                      {slotLabels[k]}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                相对权重
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  required
                  aria-label={'替换权重 ' + (i + 1)}
                  value={r.weight < 0 ? '' : r.weight}
                  onChange={(e) => update(i, { weight: e.target.value === '' ? -1 : +e.target.value })}
                />
              </label>
            </div>
            <label>
              匹配文字
              <input
                required
                maxLength={160}
                aria-label={'匹配文字 ' + (i + 1)}
                value={r.find}
                onChange={(e) => update(i, { find: e.target.value })}
              />
            </label>
            <label>
              替换文字
              <input
                required
                maxLength={160}
                aria-label={'替换文字 ' + (i + 1)}
                value={r.replace}
                onChange={(e) => update(i, { replace: e.target.value })}
              />
            </label>
          </div>
        ))}
        <button
          type="button"
          className="text-btn accent"
          disabled={substitutions.length >= 24}
          onClick={() =>
            change({
              ...value,
              substitutions: [
                ...substitutions,
                {
                  name: '替换 ' + (substitutions.length + 1),
                  slot: 'impact',
                  find: '',
                  replace: '',
                  weight: 1,
                },
              ],
            })
          }
        >
          <Plus />
          添加替换规则
        </button>
        <div className="edit-controls editor-transfer">
          <button className="text-btn" type="button" onClick={() => ref.current?.click()}>
            <FileUp />
            导入规则
          </button>
          <button className="text-btn" type="button" onClick={download}>
            <Download />
            导出规则
          </button>
          <input
            hidden
            ref={ref}
            type="file"
            aria-label="选择演化规则文件"
            accept="application/json,.json"
            onChange={(e) => {
              if (e.target.files?.[0]) void read(e.target.files[0])
            }}
          />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  )
}
