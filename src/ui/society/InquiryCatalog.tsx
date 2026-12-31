import { useEffect, useState } from 'react'
import { ChartColumn } from 'lucide-react'
import { datasets, labels, readSample, type Dataset } from '../../society/inquiry-catalog.ts'
import { defaultInquiry, type InquiryView } from '../../society/inquiry-record.ts'
import { summarizeInquiry } from '../../society/inquiry-study.ts'
import { replay } from '../../society/snapshot.ts'
import type { Society } from '../../society/types.ts'
import { Modal } from '../common.tsx'
import { Message } from './controls.tsx'
import { Results } from './InquirySweep.tsx'

// Load data only after the reader opens the archive. The offline build inlines
// the same CSV bytes and never needs to fetch files from the user's computer.
const files = import.meta.glob<string>('../../../benchmarks/inquiry/*.csv', {
  query: '?raw',
  import: 'default',
})
async function load() {
  return Promise.all(
    datasets.map(async (key) => {
      const raw = await files['../../../benchmarks/inquiry/' + key + '.csv']()
      const sample = readSample(key, raw)
      const start = replay(sample.plan.base)
      const view = defaultInquiry(start, sample.plan.actor, sample.plan.topic)
      view.left = 'C'
      return { ...sample, key, start, view, summary: summarizeInquiry(sample.rows, 'C', 'D') }
    }),
  )
}
type Samples = Awaited<ReturnType<typeof load>>
let pending: Promise<Samples> | undefined
const number = (n: number | null) => (n === null ? '—' : n.toFixed(2).replace('-', '−'))
export function InquiryCatalog({
  close,
  open,
}: {
  close: () => void
  open: (w: Society, v: InquiryView) => void
}) {
  const [samples, store] = useState<Samples>()
  const [selected, choose] = useState<Dataset>('confirmation')
  const [error, warn] = useState('')
  useEffect(() => {
    let active = true
    pending ??= load()
    pending.then(
      (rows) => {
        if (active) store(rows)
      },
      () => {
        pending = undefined
        if (active) warn('未能读取整份实验记录。可以关闭这个窗口，改用换种子复核。')
      },
    )
    return () => {
      active = false
    }
  }, [])
  const current = samples?.find((s) => s.key === selected)
  const sensitivity = samples?.filter((s) => s.plan.first === 40000) ?? []
  const max = Math.max(1, ...sensitivity.map((s) => Math.abs(s.summary.mean ?? 0)))
  return (
    <Modal wide title="已完成的早八实验" close={close}>
      <div className="sx-stack sx-pad iq-archive">
        {error ? (
          <Message error>{error}</Message>
        ) : !current ? (
          <p role="status">正在读取已复核的记录…</p>
        ) : (
          <>
            <div>
              <h3>
                <ChartColumn size={18} />
                如果身边的人也能自己查证呢？
              </h3>
              <p className="sx-prose">
                30 人校园，局部首发。赵一诺在第 2 步后查档，统计第 12 步缺席人数。同一批种子
                40000–40999，比较带签转发与口头转告的已读组均差（D 减 C）。负值表示带签时缺席更少。
              </p>
            </div>
            <div className="iq-comparisons">
              {sensitivity.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => choose(s.key)}
                  aria-pressed={s.key === selected}
                >
                  <span>{labels[s.key]}</span>
                  <span className="iq-diff" aria-hidden="true">
                    <i style={{ width: (Math.abs(s.summary.mean ?? 0) / max) * 100 + '%' }} />
                  </span>
                  <b>{number(s.summary.mean)} 人</b>
                </button>
              ))}
            </div>
            <small>
              前五项共用查证前的经历，分别调整一项规则。最后一项从开局允许自主查证。这些是不同条件下的同一批种子，不能合并成独立样本。
            </small>
            <div className="sx-line sx-wrap-row iq-sample">
              <label htmlFor="iq-archive-select">实验样本</label>
              <select
                id="iq-archive-select"
                value={selected}
                onChange={(e) => choose(e.target.value as Dataset)}
              >
                {samples?.map(({ key, plan }) => (
                  <option key={key} value={key}>
                    {labels[key]} · {plan.first}–{plan.first + plan.total - 1}
                  </option>
                ))}
              </select>
            </div>
            {current.plan.first !== 40000 && (
              <small>所选样本与上方的环境对照分开统计。此样本关闭了其他人的自主查证。</small>
            )}
            <Results
              key={selected}
              plan={current.plan}
              start={current.start}
              open={open}
              rows={current.rows}
              view={current.view}
            />
            <small>打开单组前会重新计算并与本地记录核对。结论仅适用于这套模型和规则。</small>
          </>
        )}
      </div>
    </Modal>
  )
}
