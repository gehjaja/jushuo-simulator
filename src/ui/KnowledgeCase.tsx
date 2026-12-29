import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  Info,
  Pin,
  Save,
  ScanSearch,
  UserRoundMinus,
  UsersRound,
} from 'lucide-react'
import { arms, type Arm } from '../core/batch.ts'
import type { World } from '../core/types.ts'
import type { Pair } from '../core/experiment.ts'
import { trace } from '../core/metrics.ts'
import type { Design } from '../coverage.ts'
import type { Series } from '../coverage-stats.ts'
import type { Sample } from '../coverage-run.ts'
import { Avatar } from './Avatar.tsx'
import { IconButton, Select, tickText } from './common.tsx'

export type Picked = { seed: number; arm: Arm }
type PickProps = { picked: Picked; pick: (value: Picked) => void }
type Props = PickProps & {
  series: Series
  sample: Sample
  design: Design
  hits: number[]
  pinned: boolean
  toggle: () => void
  showPath: (w: World, id: number) => void
  save: (pair: Pair) => void
}
function ChooseSeed({
  series,
  picked,
  pick,
  hits,
  pinned,
  toggle,
}: Pick<Props, 'series' | 'picked' | 'pick' | 'hits' | 'pinned' | 'toggle'>) {
  const { seed, arm } = picked
  const [draft, setDraft] = useState(String(seed))
  const last = series.start + series.count - 1
  const valid = /^\d+$/.test(draft) && Number(draft) >= series.start && Number(draft) <= last
  return (
    <div className="kn-seed-controls">
      <form
        className="kn-step"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) pick({ seed: Number(draft), arm })
        }}
      >
        <IconButton
          title="前一个种子"
          icon={ChevronLeft}
          disabled={seed === series.start}
          onClick={() => pick({ seed: seed - 1, arm })}
        />
        <label>
          Seed{' '}
          <input
            type="text"
            aria-label="复盘种子"
            aria-invalid={!valid}
            value={draft}
            inputMode="numeric"
            maxLength={10}
            title={'可输入 ' + series.start + '–' + last}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(String(seed))
            }}
          />
        </label>
        {draft !== String(seed) ? (
          <button aria-label="载入种子" className="icon-btn" disabled={!valid}>
            <Check size={17} />
          </button>
        ) : (
          <IconButton
            title="后一个种子"
            icon={ChevronRight}
            disabled={seed === last}
            onClick={() => pick({ seed: seed + 1, arm })}
          />
        )}
      </form>
      <button
        className="kn-pin icon-btn"
        aria-label="固定复盘种子"
        title="切换条件时保留当前种子与分支"
        aria-pressed={pinned}
        onClick={toggle}
      >
        <Pin size={16} />
      </button>
      {hits.length > 0 ? (
        <Select label="传出目标的种子" value="" onChange={(id) => pick({ seed: +id, arm })}>
          <option value="" disabled>
            命中种子 · {hits.length}
          </option>
          {hits.map((id) => (
            <option value={id} key={id}>
              Seed {id}
            </option>
          ))}
        </Select>
      ) : (
        <small>无命中种子</small>
      )}
      {!valid && (
        <small role="alert">
          种子范围 {series.start}–{last}
        </small>
      )}
    </div>
  )
}

function Roster({ sample, arm, design }: { sample: Sample; arm: Arm; design: Design }) {
  const { observation: obs, counts } = sample[arm]
  const { residents } = sample.pair[arm]
  const [person, choose] = useState(counts.actor ?? obs.prior[0] ?? 0)
  const state = (id: number) => {
    const labels = [obs.prior.includes(id) ? '事前知情' : '事前不知情']
    if (counts.actor === id) labels.push('首位推断者')
    if (obs.received.includes(id)) labels.push('收到')
    if (obs.relayed.includes(id)) labels.push('再传')
    if (obs.retained.includes(id)) labels.push('终局保留')
    return labels
  }
  const resident = residents[person]
  const event = design.spec.config.agenda![design.focus]
  return (
    <section aria-label="居民知情名单" className="kn-roster">
      <div className="kn-row">
        <h3>
          <UsersRound size={17} />
          {event.activity}知情名单
        </h3>
        <small>
          {obs.prior.length} / {residents.length} 人
        </small>
      </div>
      <div className="kn-roster-key">
        <span>
          <i />
          事前知情
        </span>
        <span>
          <i />
          事前不知情
        </span>
        <span>
          <i />
          收到目标说法
        </span>
      </div>
      <div className="kn-grid">
        {residents.map(({ id, name }) => {
          const title = [name, ...state(id)].join('，')
          return (
            <button
              key={id}
              aria-label={title}
              aria-pressed={person === id}
              title={title}
              onClick={() => choose(id)}
              className={
                (obs.prior.includes(id) ? 'known' : 'unknown') +
                (obs.received.includes(id) ? ' received' : '')
              }
            >
              <Avatar id={id} size={27} />
            </button>
          )
        })}
      </div>
      <div className="kn-person" aria-live="polite">
        <strong>{resident.name}</strong>
        <span>{state(person).join(' · ')}</span>
        <p>已知日程　{resident.agenda?.map((a) => a.activity).join('、') || '无'}</p>
      </div>
    </section>
  )
}

function CaseStory({
  design,
  sample,
  picked,
  showPath,
  save,
}: Pick<Props, 'sample' | 'picked' | 'design' | 'showPath' | 'save'>) {
  const { arm } = picked,
    w = sample.pair[arm]
  const { counts, counter } = sample[arm]
  const { actor, first, tick } = counts
  if (first === null || actor === null || tick === null || !counter) {
    const nearest =
      w.messages.find((m) => m.mutation === '后果推断') ??
      w.messages.find((m) => m.mutation === '范围扩大') ??
      w.messages.at(-1)!
    const reason = counts.inferred
      ? '有人推断出其他后果。'
      : counts.considered
        ? '日程推断进入过改写候选，但没有被抽中。'
        : counts.expanded
          ? '影响范围曾扩大，后果推断没有进入改写候选。'
          : '本次没有发生范围扩大或后果推断。'
    return (
      <div className="kn-miss">
        <h3>
          <Info size={17} />
          未传出目标说法
        </h3>
        <p>{reason}</p>
        <p>
          {tickText(nearest.tick)} · {w.residents[nearest.from].name}　{nearest.text}
        </p>
        <button className="text-btn accent" onClick={() => showPath(w, nearest.id)}>
          查看传播链
          <ArrowUpRight />
        </button>
      </div>
    )
  }
  const path = trace(w, first)
  const before = path.at(-2)!
  const changed = counter.log.find((e) => e.actor === actor && e.tick === tick)!
  const alternate = counter.messages[changed.outputs[0]]
  const name = w.residents[actor].name
  return (
    <>
      <div className="kn-actor">
        <Avatar id={actor} size={39} />
        <div>
          <h3>
            {name}最先推断{' '}
            <small>
              {tickText(tick)} · 第 {w.messages[first].hop} 跳
            </small>
          </h3>
          <p>
            {before.impact}
            <ArrowRight size={14} />
            <strong>{design.claim}</strong>
          </p>
        </div>
        <button className="text-btn accent" onClick={() => showPath(w, first)}>
          查看传播链
          <ArrowUpRight />
        </button>
      </div>
      <div className="kn-stage-counts">
        {['收到', '再传', '终局保留'].map((label, i) => {
          const amount = [counts.received, counts.relayed, counts.retained][i]
          const unaware = [counts.unawareReceived, counts.unawareRelayed, counts.unawareRetained][i]
          return (
            <div key={label}>
              <p>
                {label} <strong>{amount}</strong> 人
              </p>
              <small>其中 {unaware} 人事前不知情</small>
            </div>
          )
        })}
      </div>
      <div className="kn-whatif">
        <div>
          <h3>
            <UserRoundMinus size={17} />
            只从{name}的日程中移除「{design.spec.config.agenda![design.focus].activity}」
          </h3>
          <p>
            同一步{alternate ? '改为“' + alternate.impact + '”' : '没有发出消息'}，
            {counts.alternate === null
              ? '目标说法消失。'
              : '由' + w.residents[counts.alternate].name + '再次提出该说法。'}
          </p>
        </div>
        <button
          className="text-btn accent"
          title="保存原分支与移除日程后的分支，进入对照"
          onClick={() => save({ baseline: w, relaxed: counter })}
        >
          <GitCompareArrows size={16} />
          对照移除结果
        </button>
      </div>
    </>
  )
}

export function KnowledgeCase(props: Props) {
  const { picked, pick, sample, save } = props
  return (
    <section className="card kn-case" aria-label="单次复盘">
      <div className="kn-row kn-case-bar">
        <h2>
          <ScanSearch size={19} />
          单次复盘
        </h2>
        <ChooseSeed key={picked.seed} {...props} />
        <button className="btn" onClick={() => save(sample.pair)} title="保存两个分支并进入对照">
          <Save size={15} />
          保存双分支
        </button>
      </div>
      <div className="kn-case-grid">
        <div className="kn-story">
          <div className="kn-arms">
            {arms.map((arm, i) => (
              <button
                key={arm}
                aria-pressed={arm === picked.arm}
                aria-label={
                  (i ? 'B' : 'A') +
                  ' · ' +
                  (sample[arm].counts.first === null ? '未传出' : '已传出') +
                  '，分支 ' +
                  (i ? 'B' : 'A') +
                  ' 复盘'
                }
                onClick={() => pick({ ...picked, arm })}
              >
                <i className={i ? 'kn-b' : 'kn-a'} />
                {i ? 'B' : 'A'} · {sample[arm].counts.first === null ? '未传出' : '已传出'}
              </button>
            ))}
          </div>
          <CaseStory {...props} />
        </div>
        <Roster
          key={picked.seed + '-' + picked.arm + '-' + sample.pair.baseline.config.knowledge?.mode}
          sample={sample}
          arm={picked.arm}
          design={props.design}
        />
      </div>
    </section>
  )
}
