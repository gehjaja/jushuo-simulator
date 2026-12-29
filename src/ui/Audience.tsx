import { useState } from 'react'
import { type Knowledge, planAudience } from '../core/knowledge.ts'
import type { Config } from '../core/types.ts'
import { residentName } from '../core/world.ts'
import { Select } from './common.tsx'

export function audienceLabel({ knowledge }: Config) {
  if (!knowledge) return '全员知情'
  if (knowledge.mode === 'manual') return '指定名单'
  return (
    (knowledge.mode === 'independent' ? '逐项分配' : '整份分配') +
    ' ' +
    Number((knowledge.coverage * 100).toFixed(2)) +
    '%'
  )
}

// Keep assignments intact during an intermediate edit to the population field.
// Only discard IDs outside the final range at submission.
export function trimAudience(config: Config): Config {
  const k = config.knowledge
  return k?.mode === 'manual'
    ? {
        ...config,
        knowledge: {
          mode: 'manual',
          audiences: k.audiences.map((ids) => ids.filter((id) => id < config.population)),
        },
      }
    : config
}

export function AudienceEditor({ config, change }: { config: Config; change: (k?: Knowledge) => void }) {
  const { knowledge: k, agenda = [] } = config
  const [selected, setSelected] = useState(0)
  const index = Math.min(selected, agenda.length - 1)
  const population = Math.max(0, Math.min(120, Math.floor(config.population)))
  const assigned = planAudience({ ...config, population })[index]?.filter((id) => id < population) ?? []
  const coverage = k && k.mode !== 'manual' ? k.coverage : 0.5
  function assign(ids: number[]) {
    if (k?.mode === 'manual')
      change({ mode: 'manual', audiences: k.audiences.map((old, i) => (i === index ? ids : old)) })
  }
  return (
    <div className="edit-box audience-editor">
      <label>
        日程分配
        <Select
          label="日程分配"
          value={k?.mode ?? 'everyone'}
          onChange={(value) => {
            if (value === 'everyone') change()
            else if (value === 'manual')
              change({ mode: 'manual', audiences: planAudience({ ...config, population }) })
            else if (value === 'bundle' || value === 'independent') change({ mode: value, coverage })
          }}
        >
          <option value="everyone">全员知情</option>
          <option value="independent">逐项分配 · 每项分别抽人</option>
          <option value="bundle">整份分配 · 同一批人知道全部</option>
          <option value="manual">指定名单 · 逐项选择居民</option>
        </Select>
      </label>
      {k && k.mode !== 'manual' && (
        <label className="range-field">
          <span>
            每项知情比例{' '}
            <b>
              {Math.round(coverage * 100)}% · {Math.round(population * coverage)} 人
            </b>
          </span>
          <input
            type="range"
            aria-label="每项知情比例"
            min="0"
            max="100"
            step="1"
            value={Math.round(coverage * 100)}
            onChange={(e) => change({ mode: k.mode, coverage: Number(e.target.value) / 100 })}
          />
        </label>
      )}
      {k && (
        <>
          <label>
            {k.mode === 'manual' ? '指定活动' : '预览名单'}
            <Select
              label={k.mode === 'manual' ? '指定活动' : '预览名单'}
              value={index}
              onChange={(v) => setSelected(+v)}
            >
              {agenda.map((a, i) => (
                <option key={i} value={i}>
                  {i + 1} · {a.activity || '未命名活动'} · {a.time}
                </option>
              ))}
            </Select>
          </label>
          {k.mode === 'manual' ? (
            <>
              <div className="edit-controls">
                <strong>
                  {assigned.length} / {population} 人知情
                </strong>
                <div>
                  <button
                    type="button"
                    className="text-btn accent"
                    onClick={() => assign(Array.from({ length: population }, (_, id) => id))}
                  >
                    全选
                  </button>
                  <button type="button" className="text-btn" onClick={() => assign([])}>
                    全不选
                  </button>
                </div>
              </div>
              <div className="audience-list">
                {Array.from({ length: population }, (_, id) => {
                  const on = assigned.includes(id)
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={residentName(id) + '知情'}
                      aria-pressed={on}
                      onClick={() => assign(on ? assigned.filter((i) => i !== id) : [...assigned, id])}
                    >
                      {residentName(id)}
                    </button>
                  )
                })}
              </div>
            </>
          ) : (
            <p className="note audience-preview">
              {assigned.length ? assigned.map(residentName).join('、') : '无人事前知道这项活动'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
