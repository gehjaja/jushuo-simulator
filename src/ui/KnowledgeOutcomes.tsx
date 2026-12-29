import { ChevronDown, ListTree, ArrowUpRight } from 'lucide-react'
import sensitivity from '../../experiments/knowledge-robustness.json'
import { arms, type Arm } from '../core/batch.ts'
import type { World } from '../core/types.ts'
import { runCell, type Cell, type Design } from '../coverage.ts'
import type { CellSummary } from '../coverage-stats.ts'

type Props = {
  design: Design
  cell: Cell
  stats: CellSummary
  primary: boolean
  showPath: (w: World, id: number) => void
}
export function KnowledgeOutcomes({ design, cell, stats, primary, showPath }: Props) {
  const { outcomes } = stats
  function open(arm: Arm, seed: number, impact: string) {
    const world = runCell(design, cell, seed)[arm]
    const first = world.messages.find((m) => m.mutation === '后果推断' && m.impact === impact)
    if (first) showPath(world, first.id)
  }
  const { baseline: a, relaxed: b, permutations, differences, removals } = sensitivity
  return (
    <details className="card kn-outcomes-more">
      <summary>
        <ListTree size={18} />
        <strong>其他推断与移除结果</strong>
        <small>{outcomes.length} 种说法</small>
        <ChevronDown size={18} />
      </summary>
      <div className="kn-analysis">
        <section aria-label="全部后果推断">
          <h3>实际传出的后果推断</h3>
          <p>同一种说法在每个世界内只计一次。点击次数可追溯首次命中的路径。</p>
          {outcomes.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>影响槽位</th>
                  <th>A 世界数</th>
                  <th>B 世界数</th>
                </tr>
              </thead>
              <tbody>
                {outcomes.map((outcome) => (
                  <tr key={outcome.impact} className={outcome.impact === design.claim ? 'kn-target' : ''}>
                    <th scope="row">{outcome.impact}</th>
                    {arms.map((arm, i) => {
                      const { worlds, firstSeed } = outcome[arm]
                      return (
                        <td key={arm}>
                          {firstSeed === null ? (
                            '0'
                          ) : (
                            <button
                              className="text-btn accent"
                              aria-label={
                                worlds +
                                ' 次，' +
                                (i ? 'B' : 'A') +
                                ' 分支 ' +
                                outcome.impact +
                                '，种子 ' +
                                firstSeed
                              }
                              title={'查看种子 ' + firstSeed + ' 的传播链'}
                              onClick={() => open(arm, firstSeed, outcome.impact)}
                            >
                              {worlds}
                              <ArrowUpRight size={13} />
                            </button>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>当前条件下没有后果推断。</p>
          )}
        </section>
        <section>
          <h3>移除首位推断者的这项日程后</h3>
          <p>仅重跑传出“{design.claim}”的世界。下方记录原推断者同一步发出的影响。</p>
          {arms.map((arm, i) => {
            const side = stats[arm]
            const changes = primary ? removals[arm] : null
            return (
              <div className="kn-replacements" key={arm}>
                <strong>
                  <i className={i ? 'kn-b' : 'kn-a'} />
                  {i ? 'B' : 'A'} ·{' '}
                  {side.hits ? '重跑 ' + side.hits + ' 次，目标消失 ' + side.gone + ' 次' : '未传出目标说法'}
                </strong>
                {side.instead.map((item) => (
                  <div key={JSON.stringify(item.impact)}>
                    <span>
                      {item.impact === null
                        ? '未发出消息'
                        : item.impact === '未说明'
                          ? '省略影响'
                          : item.impact}
                    </span>
                    <b>{item.worlds} 次</b>
                  </div>
                ))}
                {changes && (
                  <p>
                    平均失真率上升 {changes.higher} 次，持平 {changes.same} 次，下降 {changes.lower} 次。
                  </p>
                )}
              </div>
            )
          })}
          {primary && (
            <p>
              {removals.timeOnlyIncrease}{' '}
              次重跑因时间偏差增多而失真率上升。即使目标说法消失，消息仍可能偏离原文。这里只统计主检验中传出目标的{' '}
              {removals.worlds} 个分支。
            </p>
          )}
        </section>
        {primary && (
          <p className="kn-sensitivity">
            <strong>事后检查</strong>　固定每条活动的知情人，对调同时同地的两项活动，并枚举处置词顺序。
            {permutations} 种排列中有 {differences.positive} 种 B 的传出次数更多。每 {sensitivity.n} 次中 A
            传出 {a.min}–{a.max} 次，B 传出 {b.min}–{b.max} 次。 在全部排列中都传出的种子数为 A{' '}
            {a.every.length}、B {b.every.length}。各排列使用同一批种子。
          </p>
        )}
      </div>
    </details>
  )
}
