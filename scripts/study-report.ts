import { arms, type Row } from '../src/core/batch.ts'
import type { Sweep } from './runner.ts'
import type { reference } from './study-design.ts'

export type StudyRun = {
  id: string
  title: string
  report: Sweep
  examples: { seed: number; folder: string }[]
}
const percent = (n: number) => (100 * n).toFixed(2) + '%'
const line = (...values: (string | number)[]) => '| ' + values.join(' | ') + ' |'
const labels = (row: Row) => (row.baseline.hit ? (row.relaxed.hit ? 'A、B' : 'A') : 'B')

function sampleLines({ id, title, report, examples }: StudyRun) {
  const lines: string[] = []
  for (const { seed, folder } of examples) {
    const row = report.runs.find((r) => r.seed === seed)!
    const path = id + '/' + folder + '/'
    lines.push('### ' + title + ' · 种子 ' + seed + ' · ' + labels(row) + ' 分支', '')
    for (const side of arms) {
      const hit = row[side].first
      if (!hit) continue
      lines.push(
        (side === 'baseline' ? 'A' : 'B') +
          ' 首次传出“' +
          report.observation.phrase +
          '”的路径为 **' +
          hit.trace.map((m) => m.to).join(' → ') +
          '**。共 ' +
          hit.audience +
          ' 人收到，终局有 ' +
          hit.retained +
          ' 人保留。' +
          (hit.relayed ? '收件人继续转传了该说法。' : '传播在首次送达后停止。'),
        '',
        ...hit.trace.map(
          (m) =>
            '- T+' +
            String(m.tick).padStart(2, '0') +
            '　' +
            (m.hop ? m.from + ' → ' + m.to : m.to) +
            '　' +
            (m.mutation ?? (m.hop ? '原样转发' : '投放')) +
            '　' +
            m.text,
        ),
        '',
      )
      const last = hit.trace.at(-1)
      if (last?.choice && last.selection?.rule === 'consequence') {
        const { options, probability, possibilities } = last.choice
        lines.push(
          last.from +
            '决定改写后，' +
            options.length +
            ' 项规则参与抽样，后果推断有 ' +
            possibilities +
            ' 种可选组合。抽中本次组合的条件概率为 ' +
            percent(probability) +
            '，仅适用于此次决策。',
          '',
        )
      }
    }
    lines.push(
      '[对照详情](' +
        path +
        'comparison.json) · [A 快照](' +
        path +
        'baseline.snapshot.json) · [B 快照](' +
        path +
        'relaxed.snapshot.json)',
      '',
    )
  }
  return lines
}

export function createStudyReport(results: StudyRun[], ref: Awaited<ReturnType<typeof reference>>) {
  const get = (id: string) => results.find((r) => r.id === id)!.report
  const primary = get('primary'),
    added = get('agenda'),
    transfer = get('transfer')
  const { baseline: a, relaxed: b, paired: p } = primary
  const { baseline: c, relaxed: d, paired: q } = added
  const n = ref.seeds.length
  const count = (x: number) => x + '/' + n
  const checkControls = ['shifted', 'disabled'].map((id) => {
    const related = get(id)
    return {
      id,
      identicalToPrimary: related.runs.filter((r, i) => JSON.stringify(r) === JSON.stringify(primary.runs[i]))
        .length,
    }
  })
  const sameHits = transfer.runs.filter((row, i) =>
    arms.every((k) => row[k].hit === added.runs[i][k].hit),
  ).length
  const old = { baseline: ref.baseline, relaxed: ref.relaxed }
  const conditions = results.map(({ id, title, report, examples }) => {
    const { runs, ...totals } = report
    return { id, title, ...totals, firstSeed: examples[0]?.seed ?? null, examples }
  })
  const summary = { seeds: ref.seeds, old, conditions, checkControls, transferSameHitPairs: sameHits }
  const counts = results.map(({ title, report: { baseline: a, relaxed: b, paired: p } }) =>
    line(
      title,
      a.hits,
      b.hits,
      p.onlyA,
      p.onlyB,
      p.both,
      p.neither,
      a.exact + ' / ' + b.exact,
      a.relayed + ' / ' + b.relayed,
      a.retained + ' / ' + b.retained,
    ),
  )
  const stats = results.map(({ title, report: { baseline: a, relaxed: b } }) =>
    line(
      title,
      percent(a.meanDistortion),
      percent(b.meanDistortion),
      percent(a.meanReach),
      percent(b.meanReach),
      a.meanVersions,
      b.meanVersions,
    ),
  )
  const stages = results.flatMap(({ title, report }) =>
    arms.map((key, i) => {
      const r = report[key]
      return line(title + ' · ' + (i ? 'B' : 'A'), r.expanded, r.considered, r.inferred, r.hits, r.relayed)
    }),
  )
  const distribution = new Set([c, d].flatMap((s) => s.inferences.map((f) => f.text)))
  const frequencies = [...distribution].map((text) =>
    line(text, ...[c, d].map((s) => s.inferences.find((f) => f.text === text)?.worlds ?? 0)),
  )
  const markdown = [
    '# 移除定向推断后，会传出“学校取消夜跑”吗？',
    '',
    '**只投放原通知时，A 命中 ' +
      count(a.hits) +
      '，B 命中 ' +
      count(b.hits) +
      '。** 原文和默认词表都没有“夜跑”这个活动。封闭的规则引擎可以扩大中断范围，但缺少产生这项具体活动的词语来源。',
    '',
    '**给居民一份公开日程后，A 命中 ' +
      count(c.hits) +
      '，B 命中 ' +
      count(d.hits) +
      '。** 其中仅 A 命中 ' +
      q.onlyA +
      ' 对，仅 B 命中 ' +
      q.onlyB +
      ' 对。这样少的差异不足以判断提高篡改倾向会稳定增加这个特定结论。日程组展示了已知活动和通用处置词的组合。',
    '',
    '## 配对方法',
    '',
    '> ' + primary.experiment.event,
    '',
    '从旧版结果按原顺序读取种子 0–99。每个种子生成一个 30 人校园，由林知夏投放通知，在 T+00 克隆。两臂运行 12 步，只有篡改倾向不同，A 为 20%，B 为 80%。观察目标在模拟后才用于统计。五个条件复用同一批种子，不能合并成 500 个独立样本。',
    '',
    '每个条件每臂以 100 个世界为分母。一次新投递即记一次命中，同一世界重复投递不增加次数。前四组沿用原有肯定句判定，最后一组逐字观察“文化馆取消合唱排练”。整句列要求事件或影响槽位等于目标全文。再传要求有人收到后继续转述。保留要求至少一人的终局记忆中仍有该说法，可能包括质疑者。',
    '',
    '| 条件 | A | B | 仅 A | 仅 B | 均有 | 均无 | 整句 A / B | 再传 A / B | 保留 A / B |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...counts,
    '',
    '旧版使用专门的推断路径，在同一批种子上 A 命中 ' +
      count(old.baseline.hits) +
      '，B 命中 ' +
      count(old.relaxed.hits) +
      '。它仅作历史参照。',
    '',
    '## 逐步检查改写机制',
    '',
    '下表是运行后的补充诊断，每格统计至少发生过一次该行为的世界数。居民先决定是否改写。只有当前说法涉及大范围中断，且已知日程与时间、场地匹配，后果推断才会进入候选。它还需与其他可用规则竞争，抽中后按活动和处置词的组合等概率选取。',
    '',
    '| 条件和分支 | 范围扩大 | 推断进入候选 | 实际后果推断 | 目标命中 | 收件人再传 |',
    '|---|---:|---:|---:|---:|---:|',
    ...stages,
    '',
    '公开日程含四项活动，只有夜跑、体能训练与原消息时地相符。处置词有取消、推迟、调整。以下为实际出现的推断，同一世界可以产生多种说法。',
    '',
    '| 日程组传出的新影响 | A 世界数 | B 世界数 |',
    '|---|---:|---:|',
    ...frequencies,
    '',
    '错时和禁用推断两组的逐种子输出指标与主检验完全匹配的分别有 ' +
      checkControls.map((s) => count(s.identicalToPrimary)).join(' 和 ') +
      '。文化馆组把对象换成展览和排练，保留了相同的抽样顺序和候选数。其双分支命中情况有 ' +
      count(sameHits) +
      ' 对与日程组一致。这只能验证换场景后仍可组合词语，不能视为独立的统计证据。',
    '',
    '## 失真与到达',
    '',
    '| 条件 | A 失真 | B 失真 | A 到达 | B 到达 | A 版本数 | B 版本数 |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...stats,
    '',
    '每个世界等权，差值在各组均值四舍五入前计算。仅原通知时，B 的平均失真率高出 ' +
      (100 * p.distortion).toFixed(2) +
      ' 个百分点。逐对比较，B 更高、相同和更低的分别有 ' +
      p.distortionHigher +
      '、' +
      p.distortionEqual +
      ' 和 ' +
      p.distortionLower +
      ' 对。失真度计入核心槽位变化、修饰词增加及传播跳数。到达率包含投放者。',
    '',
    '## 全部命中样例',
    '',
    ...results.flatMap(sampleLines),
    '## 复核材料',
    '',
    '主检验对照旧版 T+00 摘要逐个核验配置、居民、关系、投放与消息。五组在每个种子上使用相同居民和社交网络。共核验 1,000 个分支的完整快照和中点回放。没有调用模型、使用定向替换或筛除种子，结果仅描述此规则系统。',
    '',
    '每个压缩包解压后每行是一对完整世界快照，包含种子、A 和 B。可用 `npm run audit` 独立读取投递原文和完整槽位，核对路径、到达及失真。`wording` 表示至少一条原始投递文本包含目标，`exact` 表示完整事件或影响槽位等于目标。',
    '',
    ...results.map(
      (c) =>
        '- ' +
        c.title +
        '　[场景](' +
        c.id +
        '/scenario.json) · [逐种子 CSV](' +
        c.id +
        '/pairs.csv) · [数据与路径](' +
        c.id +
        '/sensitivity.json) · [全部快照](' +
        c.id +
        '/worlds.ndjson.gz)',
    ),
    '',
    '[独立复核结果](audit.json)',
    '',
    '[实验方案](../../experiments/protocol.md) · [旧版结果](../../benchmarks/v1/sensitivity.json) · [机器可读汇总](summary.json)',
    '',
  ].join('\n')
  return { summary, markdown }
}
