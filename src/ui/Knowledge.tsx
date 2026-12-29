import { useEffect, useMemo, useState, type RefObject } from 'react'
import { Download, SlidersHorizontal } from 'lucide-react'
import archive from '../../experiments/knowledge-results.json'
import { conditions } from '../conditions.ts'
import type { World } from '../core/types.ts'
import type { Pair } from '../core/experiment.ts'
import { prepare, type Cell } from '../coverage.ts'
import { atCell } from '../coverage-stats.ts'
import { primaryCell, runSample, type KnowledgeSummary } from '../coverage-run.ts'
import { setKnowledgeLink, type KnowledgeLink } from '../knowledge-link.ts'
import { Modal, Select } from './common.tsx'
import { CoverageChart, Methods, OutcomeStats, Stimulus } from './KnowledgeChart.tsx'
import { KnowledgeOutcomes } from './KnowledgeOutcomes.tsx'
import { KnowledgeCase, type Picked } from './KnowledgeCase.tsx'
import { KnowledgeSetup, Exports } from './KnowledgeSetup.tsx'
import type { CustomStudy } from '../custom-study.ts'

const archived = archive as KnowledgeSummary
const campus = prepare(conditions()[1].spec)
type Group = 'repeat' | 'holdout' | 'custom'
type Props = {
  active: boolean
  initial?: KnowledgeLink
  world: World
  topic: number
  sampleWorld: RefObject<World | null>
  showPath: (w: World, id: number) => void
  save: (pair: Pair, claim: string) => void
}

export function Knowledge({ active, initial, world, topic, sampleWorld, showPath, save }: Props) {
  const [dialog, open] = useState<'setup' | 'details' | 'exports' | null>(null)
  const [custom, setCustom] = useState<CustomStudy>()
  const [group, setGroup] = useState<Group>(initial?.group ?? 'holdout')
  const [cell, setCell] = useState<Cell>(
    initial ? { mode: initial.mode, percent: initial.percent } : primaryCell,
  )
  const [selected, select] = useState<{ seed?: number; arm?: Picked['arm'] }>({
    seed: initial?.seed,
    arm: initial?.arm,
  })
  const [pinned, pin] = useState(false)
  const { design, report, csv } =
    group === 'custom' && custom ? custom : { design: campus, report: archived, csv: undefined }
  const series = report.series[group]
  const stats = atCell(series, cell)
  const hits = useMemo(
    () => [...new Set([...stats.baseline.seeds, ...stats.relaxed.seeds])].sort((a, b) => a - b),
    [stats],
  )
  const seed = selected.seed ?? hits[0] ?? series.start
  const preferred = (s: number) =>
    stats.relaxed.seeds.includes(s) && !stats.baseline.seeds.includes(s) ? 'relaxed' : 'baseline'
  const arm = selected.arm ?? preferred(seed)
  const sample = useMemo(() => runSample(design, cell, seed), [design, cell, seed])
  const isPrimary =
    group === 'holdout' && cell.mode === primaryCell.mode && cell.percent === primaryCell.percent
  const close = () => open(null)
  function changeGroup(next: Group) {
    setGroup(next)
    pin(false)
    select({})
  }
  function chooseCell(next: Cell) {
    select(pinned ? { seed, arm } : {})
    setCell(next)
  }
  function pick(value: Picked) {
    select(value.seed === seed ? value : { ...value, arm: preferred(value.seed) })
  }
  useEffect(() => {
    if (!active) return
    sampleWorld.current = sample.pair[arm]
    setKnowledgeLink(group === 'custom' ? undefined : { group, ...cell, seed, arm })
  }, [sample, group, cell, seed, arm, active, sampleWorld])

  return (
    <section className="subpage knowledge" hidden={!active}>
      <div className="page-heading">
        <h1>知情实验</h1>
        <Select label="种子组" value={group} onChange={(v) => changeGroup(v as Group)}>
          <option value="holdout">留出组 · 1,000 对</option>
          <option value="repeat">复核组 · 100 对</option>
          {custom && <option value="custom">自定义 · {custom.report.series.custom.count} 对</option>}
        </Select>
        <div className="button-group">
          <button className="btn" onClick={() => open('exports')}>
            <Download size={16} />
            导出数据
          </button>
          <button className="btn primary" onClick={() => open('setup')}>
            <SlidersHorizontal size={16} />
            自定义实验
          </button>
        </div>
      </div>
      <Stimulus design={design} open={() => open('details')} />
      <div className="kn-overview">
        <CoverageChart cell={cell} design={design} series={series} change={chooseCell} />
        <OutcomeStats
          cell={cell}
          summary={stats}
          test={isPrimary ? report.primary?.p : undefined}
          details={() => open('details')}
        />
      </div>
      <KnowledgeCase
        key={group + '-' + cell.mode + '-' + cell.percent}
        picked={{ seed, arm }}
        pick={pick}
        hits={hits}
        pinned={pinned}
        toggle={() => pin(!pinned)}
        sample={sample}
        series={series}
        design={design}
        showPath={showPath}
        save={(pair) => save(pair, design.claim)}
      />
      <KnowledgeOutcomes design={design} cell={cell} stats={stats} primary={isPrimary} showPath={showPath} />
      <p className="kn-foot">
        {group === 'custom' ? '结果由本页计算，刷新前请导出。' : '汇总来自固定实验，单次复盘在本机重新计算。'}
        默认显示最小命中种子，无命中时从首个种子开始。固定种子后可切换分配方式和知情比例。保存和对照会在本地新增两个分支。
      </p>
      {dialog === 'details' && (
        <Modal title="实验条件与统计口径" close={close}>
          <Methods design={design} series={series} cell={cell} formal={group !== 'custom'} />
        </Modal>
      )}
      {dialog === 'exports' && (
        <Modal title="导出实验数据" close={close}>
          <Exports report={report} design={design} csv={csv} />
        </Modal>
      )}
      {dialog === 'setup' && (
        <Modal title="自定义知情实验" close={close}>
          <KnowledgeSetup
            world={world}
            topic={topic}
            finish={(result) => {
              setCustom(result)
              changeGroup('custom')
              setCell(primaryCell)
              close()
            }}
            close={close}
          />
        </Modal>
      )}
    </section>
  )
}
