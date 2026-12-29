import { arms } from '../src/core/batch.ts'
import { trace } from '../src/core/metrics.ts'
import { validateRules } from '../src/core/world.ts'
import { cellKey, designCells, type Design } from '../src/coverage.ts'
import { runSample, type KnowledgeSummary } from '../src/coverage-run.ts'
import type { CellSummary } from '../src/coverage-stats.ts'
import type { auditKnowledge } from './audit-knowledge.ts'

const percent = (p: number) => Number((100 * p).toFixed(3)) + '%'
const interval = ([lo, hi]: number[]) => percent(lo) + '–' + percent(hi)
const row = (...items: (string | number)[]) => '| ' + items.join(' | ') + ' |'
const label = (s: string) => s.replace(/[\r\n]+/gu, ' ').replace(/[\\`*_[\]<>|&]/gu, '\\$&')
function stageRows(cell: CellSummary) {
  const { baseline: a, relaxed: b } = cell
  return [
    row('指标', 'A', 'B'),
    row('---', '---:', '---:'),
    row('有过范围扩大', a.expanded, b.expanded),
    row('后果推断曾进入候选', a.considered, b.considered),
    row('发生过任意后果推断', a.inferred, b.inferred),
    row('目标传出', a.hits, b.hits),
    row('有人收到后再传', a.relayed, b.relayed),
    row('终局仍有人保留', a.retained, b.retained),
    row('事前不知情者收到', a.unawareReceived, b.unawareReceived),
    row('事前不知情者再传', a.unawareRelayed, b.unawareRelayed),
    row('事前不知情者终局保留', a.unawareRetained, b.unawareRetained),
    row('删除首位推断者该条日程后消失', a.gone, b.gone),
    row('删除后仍出现', a.hits - a.gone, b.hits - b.gone),
    '',
    '各行统计至少发生一次的世界数。删除日程只对命中世界执行。下面按居民计数，同一世界同一阶段每人记一次，括号内为事前不知道该活动的人数。',
    '',
    row('居民人次', 'A', 'B'),
    row('---', '---:', '---:'),
    ...(['received', 'relayed', 'retained'] as const).map((k, i) => {
      const unaware = (['unawareReceived', 'unawareRelayed', 'unawareRetained'] as const)[i]
      return row(
        ['收到', '再传', '终局保留'][i],
        ...arms.map((side) => cell[side].people[k] + '（' + cell[side].people[unaware] + '）'),
      )
    }),
    '',
  ]
}

export function writeup(
  summary: KnowledgeSummary,
  design: Design,
  checks: Awaited<ReturnType<typeof auditKnowledge>>,
) {
  const { spec, claim } = design
  const title = label(claim)
  const cfg = spec.config
  const aRules = validateRules(spec.rules ?? {})
  const lines = [
    '# 谁事先知道日程，会改变传言吗？',
    '',
    '原始通知为“' + label(spec.event.text) + '”。观察目标为影响槽位完整等于“' + title + '”的首次投递。',
    '',
  ]
  if (summary.primary) {
    const { baseline: a, relaxed: b, paired: p, n } = summary.series.holdout.cells['independent-50']
    const { p: value, alpha } = summary.primary
    lines.push(
      '## 主检验',
      '',
      '在 ' +
        n +
        ' 对新种子中，每项活动分别分给 ' +
        Math.round(cfg.population / 2) +
        ' 人。A 有 **' +
        a.hits +
        ' 次**传出目标说法，B 有 **' +
        b.hits +
        ' 次**。B 减 A 为 **' +
        (p.delta > 0 ? '+' : '') +
        Number((p.delta * 100).toFixed(3)) +
        ' 个百分点**。',
      '',
      row('分支', '篡改倾向', '传出次数', '传出率', '95% Wilson 区间'),
      row('---', '---:', '---:', '---:', '---:'),
      row('A', percent(aRules.mutation), a.hits + ' / ' + n, percent(a.hits / n), interval(a.interval)),
      row('B', percent(spec.mutationB), b.hits + ' / ' + n, percent(b.hits / n), interval(b.interval)),
      '',
      '仅 A 有 ' +
        p.onlyA +
        ' 对，仅 B 有 ' +
        p.onlyB +
        ' 对，两边都有 ' +
        p.both +
        ' 对，两边都没有 ' +
        p.neither +
        ' 对。' +
        (value === null
          ? '没有不一致对，无法区分两分支。'
          : '配对双侧精确 McNemar 检验 p = ' +
            Number(value.toPrecision(8)) +
            '，' +
            (value < alpha ? '低于' : '未低于') +
            '预设的 ' +
            alpha +
            ' 参考水平。'),
      '',
      '传言可从短时局部中断经范围扩大和日程推断产生。活动名来自已有日程，处置词来自通用词表。没有日程时，两个分支都没有传出这条说法。实验说明的是给定背景知识和规则下的组合推断，不能证明关灯本身会导致取消夜跑，或估计现实中的发生率。',
      '',
    )
    const first = Math.min(...a.seeds, ...b.seeds)
    if (Number.isFinite(first)) {
      const side = a.seeds.includes(first) ? 'baseline' : 'relaxed'
      lines.push(
        '主检验首次命中为种子 ' +
          first +
          '。[双分支对照](examples/primary/comparison.json) · [移除日程前后](examples/primary/' +
          side +
          '.without.comparison.json) · [可复现场景](examples/primary/scenario.json)',
        '',
      )
    }
  } else lines.push('这是自定义场景的描述性实验，不作预设主检验。', '')
  lines.push(
    '## 实验条件',
    '',
    '- ' +
      cfg.population +
      ' 人，初始有向关系密度 ' +
      percent(cfg.density) +
      '，从 ' +
      cfg.startTime +
      ' 起推进 ' +
      cfg.duration +
      ' 步，每步 ' +
      cfg.minutesPerTick +
      ' 分钟。A、B 只调整篡改倾向，从 ' +
      percent(aRules.mutation) +
      ' 改到 ' +
      percent(spec.mutationB) +
      '。',
    '- 整份模式让同一批人知道全部日程。逐项模式按活动分别洗牌。两模式第一项的名单一致，覆盖率上升时保留此前名单。端点共用，表中每行分母为该组全部种子。',
    '- 分配只影响事前知识。衡量再传时要求父消息和发出的消息都含有相同的完整影响槽位。终局保留表示本轮信念记忆指向该说法，不代表认同，也不包含末步尚未处理的收件箱。',
    '- 同一批种子在不同条件下反复使用。跨行数据有依赖，不能相加当作独立样本。区间和检验依赖各随机种子近似独立的假设。除明确标注的主检验外，所有比较仅作描述。',
    '',
  )
  for (const [id, series] of Object.entries(summary.series)) {
    const cells = series.cells,
      selected = cells['independent-50'],
      bundle = cells['bundle-50']
    lines.push(
      '## ' +
        (id === 'holdout' ? '留出组' : id === 'repeat' ? '复核组' : '自定义组') +
        ' · 种子 ' +
        series.start +
        '–' +
        (series.start + series.count - 1) +
        ' · 每臂 ' +
        series.count +
        ' 次',
      '',
      row(
        '事前知情',
        '分配',
        'A 传出',
        'B 传出',
        '仅 A',
        '仅 B',
        '均有',
        '均无',
        'A 再传',
        'B 再传',
        'A 保留',
        'B 保留',
      ),
      row('---:', '---', '---:', '---:', '---:', '---:', '---:', '---:', '---:', '---:', '---:', '---:'),
      ...designCells.map((cell) => {
        const { baseline: a, relaxed: b, paired: p } = cells[cellKey(cell)]
        const mode =
          cell.percent === 0 || cell.percent === 100 ? '共用' : cell.mode === 'bundle' ? '整份' : '逐项'
        return row(
          cell.percent + '%',
          mode,
          a.hits,
          b.hits,
          p.onlyA,
          p.onlyB,
          p.both,
          p.neither,
          a.relayed,
          b.relayed,
          a.retained,
          b.retained,
        )
      }),
      '',
      '### 半数知情时的分配差异',
      '',
      row('分支', '整份传出', '逐项传出', '只在整份出现', '只在逐项出现'),
      row('---', '---:', '---:', '---:', '---:'),
      ...arms.map((arm) => {
        const left = bundle[arm],
          right = selected[arm]
        const common = new Set(left.seeds)
        const overlap = right.seeds.filter((seed) => common.has(seed)).length
        return row(
          arm === 'baseline' ? 'A' : 'B',
          left.hits,
          right.hits,
          left.hits - overlap,
          right.hits - overlap,
        )
      }),
      '',
      '### 逐项分配 50% 时的传递与记忆',
      '',
      ...stageRows(selected),
      ...arms.map(
        (arm) =>
          '- ' +
          (arm === 'baseline' ? 'A' : 'B') +
          ' 命中种子为 ' +
          (selected[arm].seeds.join('、') || '无') +
          '。',
      ),
      '',
    )
    lines.push(
      '### 补充观察 · 逐项分配 50% 时的所有推断',
      '',
      '每种影响在同一世界内去重，一个世界可以传出多种说法。下表只统计实际选中后果推断并送达的版本。',
      '',
    )
    if (selected.outcomes.length) {
      lines.push(
        row('影响', 'A 世界数', 'B 世界数'),
        row('---', '---:', '---:'),
        ...selected.outcomes.map((o) => row(label(o.impact), o.baseline.worlds, o.relaxed.worlds)),
        '',
      )
    } else lines.push('两边均无后果推断。', '')
    for (const arm of arms) {
      const side = selected[arm]
      if (side.hits)
        lines.push(
          '- ' +
            (arm === 'baseline' ? 'A' : 'B') +
            ' 分支移除日程后，原推断者在同一步的影响分布为' +
            side.instead
              .map(
                (o) =>
                  (o.impact === null ? '未发出消息' : '“' + label(o.impact) + '”') + ' ' + o.worlds + ' 次',
              )
              .join('、') +
            '。',
        )
    }
    lines.push('')
    const example = summary.examples[id]
    if (!example) continue
    const { arm, seed, cell } = example
    const sample = runSample(design, cell, seed)
    const world = sample.pair[arm]
    const { counts, counter } = sample[arm]
    const original = world.messages[counts.first!]
    const name = world.residents[original.from].name
    const changed = counter!.log.find((e) => e.tick === original.tick && e.actor === original.from)!
    const replacement = counter!.messages[changed.outputs[0]]
    const link = 'examples/' + id + '/'
    lines.push(
      '### 按种子升序的首个命中示例',
      '',
      '种子 ' +
        seed +
        '，' +
        (cell.mode === 'bundle' ? '整份' : '逐项') +
        '分配 ' +
        cell.percent +
        '%，' +
        (arm === 'baseline' ? 'A' : 'B') +
        ' 分支。此示例从全部条件选取。',
      '',
      ...trace(world, original.id).map(
        (m) =>
          '- T+' +
          m.tick +
          '　' +
          (m.hop ? world.residents[m.from].name + ' → ' : '') +
          world.residents[m.to].name +
          '　' +
          (m.mutation ?? (m.hop ? '转发' : '投放')) +
          '　' +
          label(m.text),
      ),
      '',
      '仅移除' +
        name +
        '事前获知的“' +
        label(cfg.agenda![design.focus].activity) +
        '”日程并从起点重跑。该步' +
        (replacement ? '影响变为“' + label(replacement.impact) + '”' : '没有发出消息') +
        '，此后' +
        (counts.alternate === null ? '未出现' : '仍出现') +
        '目标说法。',
      '',
      '[A 快照](' +
        link +
        'baseline.snapshot.json) · [B 快照](' +
        link +
        'relaxed.snapshot.json) · [移除日程后](' +
        link +
        'without.snapshot.json)',
      '',
    )
  }
  lines.push(
    '## 复核与数据',
    '',
    '独立核算覆盖 ' +
      checks.seeds +
      ' 个种子、' +
      checks.pairs +
      ' 对、' +
      checks.worlds +
      ' 个世界、' +
      checks.deliveries +
      ' 次投递。另有 ' +
      checks.interventions +
      ' 次路径干预，' +
      '不计入样本量。' +
      (checks.endpoints ? '复核组共 ' + checks.endpoints + ' 条端点轨迹与 v2 对应记录逐条一致。' : ''),
    '',
    '[场景](scenario.json) · [逐对表格](pairs.csv) · [汇总与种子](summary.json) · [逐跳证据](proof.ndjson.gz) · [核算结果](audit.json)',
    '',
  )
  return lines.join('\n')
}
