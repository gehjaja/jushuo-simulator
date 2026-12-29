import { explanation, plans, sign } from './parallel.ts'
import { scenarios, signalLabels } from './scenarios.ts'
import { precise, type Summary, type Trial } from './study.ts'

export type Study = { seeds: number[]; samples: Summary[] }
export function pairedCSV(trials: Trial[]) {
  const rows = trials.flatMap((t) =>
    t.lanes.map(({ title, ...lane }) => ({
      scenario: t.design.scenario,
      opening: t.design.audience ?? 'default',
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

const percent = (x: number) => (100 * x).toFixed(2) + '%'
export function highlight(s: Summary) {
  const [a, b] = s.lanes
  const { scenario, rules, population } = s.design
  if (scenario === 'morning') {
    if (s.plan === 'signals')
      return `在 ${s.n} 组早八实验中，末步全员不信却缺席的次数分别为${s.lanes.map((l) => l.title + ' ' + l.finalAll + ' 次').join('，')}。`
    const compare =
      s.plan === 'script' && b.changed
        ? `自主查证倾向从 ${percent(rules.checking)} 调至 0 后，末步有 ${b.finalAll} 组仍全员如此。`
        : `${b.title}条件下，末步有 ${b.finalAll} 组仍全员如此。`
    return `早八实验的 ${s.n} 组基准世界中，${a.ever} 组曾出现全员不信却缺席，末步还有 ${a.finalAll} 组。${compare}`
  }
  if (scenario === 'party' && s.plan === 'script' && s.fork === 0) {
    const quorum = Math.ceil(population * 0.3)
    return `开团实验中，${s.lanes.map((l) => l.title + '的成团率为 ' + percent(l.event.mean)).join('，')}。D 的 ${s.lanes[3].title}直接达到 ${quorum} 人的成团门槛。`
  }
  if (scenario === 'utopia' && s.plan === 'script')
    return `乌托邦实验中，平均新增敌对关系次数分别为${s.lanes.map((l) => l.title + ' ' + Number(l.event.mean.toFixed(2))).join('，')}。统计包括同一对人缓和后再次敌对的情况。`
  return ''
}
export function summaryText({ seeds, samples }: Study) {
  const n = seeds.length
  const points = (v: number) => sign(Number((100 * v).toFixed(2)))
  const findings = samples
    .filter((s) => s.plan === 'script' || s.plan === 'signals')
    .map(highlight)
    .filter(Boolean)
  const lines = [
    '# 《据说》V2.0 · 平行世界实验记录',
    '',
    `使用种子 ${seeds[0]} 到 ${seeds.at(-1)}，每个条件 ${n} 组配对。共 ${samples.length * n} 组、${samples.length * n * 4} 个世界。每组世界共享初始人口、关系和随机种子，A 保留原规则，B、C、D 分别只改变一项。`,
    '',
    '> ' + explanation,
    ...(samples.some((s) => s.design.audience === 'neighbors')
      ? [
          '',
          '局部首发时，尚未收到消息的居民不会作出该议题的选择。主表分母仍包括所有居民。补充比例只统计已知晓的居民，先在每个种子内按人次计算，再取平均。',
        ]
      : []),
    '',
    ...(findings.length ? ['## 主要观察', '', ...findings.map((t) => '- ' + t), ''] : []),
    '## 读表方式',
    '',
    '- 同一组种子会在各剧本和方案中复用。配对比较以种子为单位，所有分支的运行总数不等于独立样本量。',
    '- “不信却行动”指已处理过消息，个人相信程度低于 50%，仍选择该说法对应的肯定行动。50% 代表未决。分母是分支后全部居民与步数的乘积。',
    '- “曾全员”和“末步全员”分别记录分支后至少一次全员不信却行动、最后一步全员仍如此的实验次数。不同剧本中的行动含义不同。',
    '- 差值按相同种子用各分支减 A，再取均值。95% 区间用配对差均值 ± 1.96 倍蒙特卡洛标准误估计，少于 30 组不计算。它仅反映本次抽样的数值波动。',
    '- 平均信任、组织数和排斥关系均看最后一步。个人排斥按有向关系计，集体排斥按组织与被限制居民的配对计。新增敌对与分裂按事件计。实验统计保留 6 位小数。',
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
      ...(s.plan === 'signals'
        ? [
            `A 按原规则（${signalLabels[s.design.rules.peerEvidence ?? 'both']}）估计他人信念。四个世界自主查证倾向均为 ${percent(s.design.rules.checking)}。B 只用发言，C 只用可见行动，D 不使用这两类新线索。原有预期会衰减，私人证据的计算方式不变，后续沟通和行为可能分化。`,
          ]
        : []),
      ...(s.design.audience === 'neighbors'
        ? [
            '首发仅限发言人及其联系人。末步平均已知晓人数为' +
              s.lanes.map((l) => l.id + ' ' + l.know.mean.toFixed(2)).join('，') +
              '。',
            '末步全员知晓的组数为' + s.lanes.map((l) => l.id + ' ' + l.allInformed).join('，') + '。',
            '只看已知晓的人次，不信却行动的平均比例为' +
              s.lanes.map((l) => l.id + ' ' + percent(l.gapKnown.mean)).join('，') +
              '。',
          ]
        : []),
      '',
      '| 世界 | 曾全员 | 末步全员 | 不信却行动 | Δ 百分点 | 95% 区间 | 降 / 平 / 升 | 平均信任 | 组织数 | 个人排斥 | 集体排斥 |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    )
    for (const l of s.lanes) {
      const ci = l.difference.interval?.map(points).join(' 至 ') ?? '—'
      const effect =
        l.id === 'A'
          ? '— | — | —'
          : `${points(l.difference.mean)} | ${ci} | ${l.lower} / ${l.tied} / ${l.higher}`
      lines.push(
        `| ${l.id} ${l.title}${!l.changed && l.id !== 'A' ? '（条件已满足）' : ''} | ${l.ever} | ${l.finalAll} | ${percent(l.gap.mean)} | ${effect} | ${percent(l.meanTrust.mean)} | ${l.groups.mean.toFixed(2)} | ${l.excluded.mean.toFixed(2)} | ${l.groupExclusions.mean.toFixed(2)} |`,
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
    '早八开场给首批听众一条较弱的肯定传言，单凭这条证据无法让个人相信程度过半。模型会把其他人的发言与可见行动当作信念的信号，因此可能高估支持率。签名回执对私人判断有很强的约束。巴别塔两区的初始词义倾向和第一条口头解释已有差异。',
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
