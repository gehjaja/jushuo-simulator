import { explanation, plans, sign } from './parallel.ts'
import { scenarios } from './scenarios.ts'
import { precise, type Summary, type Trial } from './study.ts'

export type Study = { seeds: number[]; samples: Summary[] }
export function pairedCSV(trials: Trial[]) {
  const rows = trials.flatMap((t) =>
    t.lanes.map(({ title, ...lane }) => ({
      scenario: t.design.scenario,
      plan: t.plan,
      fork: t.fork,
      population: t.design.population,
      duration: t.design.duration,
      seed: t.seed,
      ...lane,
      gap_delta: precise(lane.gap - t.lanes[0].gap),
      event_delta: precise(lane.event - t.lanes[0].event),
    })),
  )
  return (
    [Object.keys(rows[0]), ...rows.map((row) => Object.values(row))].map((r) => r.join(',')).join('\n') + '\n'
  )
}

export function summaryText({ seeds, samples }: Study) {
  const n = seeds.length
  const percent = (x: number) => (100 * x).toFixed(2) + '%'
  const points = (v: number) => sign(Number((100 * v).toFixed(2)))
  const lines = [
    '# 《据说》V2.0 · 平行世界实验记录',
    '',
    `使用种子 ${seeds[0]} 到 ${seeds.at(-1)}，每个条件 ${n} 组配对。共 ${samples.length * n} 组、${samples.length * n * 4} 个世界。每组世界共享初始人口、关系和随机种子，A 保留原规则，B、C、D 分别只改变一项。`,
    '',
    '> ' + explanation,
    '',
    '## 读表方式',
    '',
    '- “不信却行动”指已处理过消息，个人相信程度低于 50%，仍选择该说法对应的肯定行动。50% 代表未决。分母是分支后全部居民与步数的乘积。',
    '- “曾全员”和“末步全员”分别记录分支后至少一次全员不信却行动、最后一步全员仍如此的实验次数。不同剧本中的行动含义不同。',
    '- 差值按相同种子用各分支减 A，再取均值。95% 区间用配对差均值 ± 1.96 倍蒙特卡洛标准误估计，少于 30 组不计算。它仅反映本次抽样的数值波动。',
    '- 平均信任、组织数和排斥关系均看最后一步。排斥按有向关系计。新增敌对与分裂按事件计。实验统计保留 6 位小数。',
    '',
    '## 实验指标',
    '',
    '| 剧本 | 方案 | 统计量 | A | B | C | D |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
  ]
  for (const s of samples) {
    const format = ['liar', 'ballot', 'party', 'babel'].includes(s.design.scenario)
      ? percent
      : (v: number) => String(Number(v.toFixed(3)))
    lines.push(
      `| ${scenarios[s.design.scenario].title} | ${plans[s.plan]} | ${s.metric} | ${s.lanes.map((l) => format(l.event.mean)).join(' | ')} |`,
    )
  }
  for (const s of samples) {
    const { scenario, firstSpeaker, population, duration } = s.design
    lines.push(
      '',
      `## ${scenarios[scenario].title} · ${plans[s.plan]}`,
      '',
      scenarios[scenario].description,
      s.lanes.map((l) => l.id + ' ' + l.title).join('，') + '。',
      `每个世界 ${population} 人，首位指定居民编号 ${firstSpeaker}，第 ${s.fork} 步分支，运行至第 ${duration} 步。`,
      '',
      '| 世界 | 曾全员 | 末步全员 | 不信却行动 | Δ 百分点 | 95% 区间 | 降 / 平 / 升 | 平均信任 | 组织数 | 排斥 |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    )
    for (const l of s.lanes) {
      const ci = l.difference.interval?.map(points).join(' 至 ') ?? '—'
      const effect =
        l.id === 'A'
          ? '— | — | —'
          : `${points(l.difference.mean)} | ${ci} | ${l.lower} / ${l.tied} / ${l.higher}`
      lines.push(
        `| ${l.id} ${l.title}${!l.changed && l.id !== 'A' ? '（条件已满足）' : ''} | ${l.ever} | ${l.finalAll} | ${percent(l.gap.mean)} | ${effect} | ${percent(l.meanTrust.mean)} | ${l.groups.mean.toFixed(2)} | ${l.excluded.mean.toFixed(2)} |`,
      )
    }
    lines.push(
      '',
      `查看[单组差异报告](./${scenario}-${s.plan}/comparison.md)或[下载四世界回放](./${scenario}-${s.plan}/comparison.json)。`,
    )
  }
  lines.push(
    '',
    '## 模型边界',
    '',
    '制度对照 B 在分支时公开可用原始记录，并每三步刷新，报名表每步刷新。C 把核验回执定向发给获提名较多的居民，名额为人口的 12% 向上取整，以后每三步重新选人。D 把记忆缩至至多两条。已删除的档案无法恢复。',
    '',
    '认知与传播对照 B 把社会压力系数调至 0，C 按转述人数累积口头证据，D 停止自动转述。社会压力项直接影响协调、报名和投票决策。另两种专门机制有各自的评分规则，故部分条件可能没有差异。',
    '',
    '剧本变量每次只调整一项。投票改变社会压力，开团按编号让首批未报名者主动报名，保留原来的自主交流。巴别塔调整改写倾向，乌托邦调整人均库存。其余场景只改变自主查证倾向，实际查证还受怀疑程度、已有核验记录和间隔限制影响。',
    '',
    '初始消息内容、证据权重、活动意愿、交际圈和决策阈值均是建模选择。全员场景可能在下一步消退。一次种子结果不足以推断机制在其他设定下同样成立。',
    '',
    '逐种子明细见 [pairs.csv](./pairs.csv)，实验配置、均值和标准误见 [summary.json](./summary.json)。',
    '',
  )
  return lines.join('\n')
}
