# 据说 · 微型人类社会实验室 V2.1

[![许可证：MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**[先玩一局「明早的课，真的取消了？」](https://gehjaja.github.io/jushuo-simulator/)** · [进入完整实验室](https://gehjaja.github.io/jushuo-simulator/?society) · [一人查证](https://gehjaja.github.io/jushuo-simulator/?society=morning&inquiry=example) · [扮演一名居民](https://gehjaja.github.io/jushuo-simulator/?society=morning&resident=4) · [进入传播实验](https://gehjaja.github.io/jushuo-simulator/?propagation)

班级群里有人说早八取消了。你会让赵一诺查一下课表，还是先不回应？**紫色箭头**标出消息的去向。点「谁影响了谁」逐段看原话和收件人的反应，点座位上的头像看这个人怎么想。到了结局，点另一种做法就能看同一班人会怎么选。

[![快速体验，帮赵一诺决定下一步，右边的座位图显示每个人的上课计划](experiments/classroom-preview.png)](https://gehjaja.github.io/jushuo-simulator/)

这局选用种子 1115，只有赵一诺能主动查证。结局由模型计算，换一组人或规则可能得到不同结果。选择「深入对比这局」可以打开同一局的完整回放。

用同一组虚拟居民对照传播机制。规则编辑器、命令行、网页批量实验和回放共用 TypeScript 内核。默认全程本地运行，不需要账号、数据库或模型服务。

[一人查证与复现指南](experiments/inquiry-guide.md) · [全部查证样本](benchmarks/inquiry/README.md) · [社会实验室总指南](experiments/society-guide.md) · [渡轮自定义复核方案](experiments/inquiry-ferry.json)

**在线体验**　快速体验独立运行，刷新后从头开始。右上角「进入实验室」回到本机的实验进度。若正在扮演居民，将优先恢复该居民的视角。要保留自己的实验进度，请在「实验存档」中导出回放。

**离线使用**　下载 [V2.1 离线网页包](https://github.com/gehjaja/jushuo-simulator/archive/refs/heads/gh-pages.zip)，解压后用浏览器打开 `society.html` 或 `jushuo.html`。这两个文件均可单独复制使用。包含源码和实验报告的完整包里，对应的入口位于 `dist/` 目录。

**从源码启动**　使用 Node.js 22.18 或更高版本，执行 `npm ci` 和 `npm run dev`，在开发服务器地址后加上 `/?story` 进入快速体验，或加上 `/?society=morning&inquiry=example` 打开一人查证。执行 `npm run build` 可自行生成单文件离线版。

## 同样改了主意，真是因为这条消息吗？

两位同学都在第 5 轮收到课表，第 6 轮从打算缺席改成照常到课。把其中一份转发单独拿掉，结果就不同了。

| 点开传播路径 | 第 6 轮读完 | 少了最后这一条 |
| --- | --- | --- |
| [教务处 → 赵一诺 → 江悦 → 王浩](https://gehjaja.github.io/jushuo-simulator/?story=trace) | 王浩认为停课的可能性为 1.5%，打算到课 | 估计为 45.7%，打算缺席 |
| [教务处 → 赵一诺 → 苏晴 → 夏桐](https://gehjaja.github.io/jushuo-simulator/?story=trace&student=11) | 夏桐认为停课的可能性为 1.5%，打算到课 | 方远也转来了同一份课表，夏桐仍打算到课 |

[![沿江悦发给王浩的课表，对照读之前、读之后和少了这条时的决定](experiments/influence-preview.png)](https://gehjaja.github.io/jushuo-simulator/?story=trace)

「少这条」只重算这一人的一次判断，保留当时记住的其他消息和同伴行动。要看随后全班如何变化，可用「一人查证」或「平行世界」重跑。完整实验室的自定义事件也能[逐段追踪](experiments/society-guide.md#沿一条消息找人)。

## 一人查证，谁会改变行动？

赵一诺听说“明天的早八课取消了”。让她沉默一步、只看课表、口头转告或带签转发，观察同一群人会怎么做。可以同步倒回第一次分歧，点头像核对一位居民的判断，或调整规则、选另一批种子重新运行。实验者只干预一次交流，之后每个人都自行决定是否到课。

![早八示例 1115，同时回看四个分支，沿行动流向查看赵一诺在两侧的个人判断](experiments/inquiry-preview.png)

**当大家都能自己查课表，带签转发还有多大影响？** 在另一批 1,000 组配对校园里，828 组的赵一诺在第 2 步结束时已读过传言。持续关闭自主查证时，带签转发比口头转告平均少 14.64 人缺席。保留相同的前两步经历，恢复自主查证后，差距缩小到 0.20 人。实验给可核验记录很高的证据权重，结果只适用于本模型。

- 在「一人查证 → 已完成实验」浏览 8 份样本，筛选两种方向同时出现、曾经分歧又持平等情况。7,100 行记录来自 2,100 个不同种子。
- 在「载入案例」选 30050，末步两边均无人缺席，点「分歧峰值」回到第 7 步，当时有 17 人选择不同。选 30296，点击「拆解这一步」看王浩为什么没收到回执却改变了行动。
- 用「换种子复核」重跑自己的议题。保存「复核方案 JSON」后可以在实验存档导入重算，也可用命令行逐列验证。

```sh
npm run inquiry:replay -- experiments/inquiry-ferry.json
npm run society:inquiry
npm run audit:inquiry
npm run society:sensitivity
npm run audit:sensitivity
npm run verify:inquiry
```

主实验和补充实验的结果分别写入 `results/inquiry` 与 `results/inquiry-sensitivity`。最后一步需要 Chromium 和两套完整结果，核对离线版中存下的样本、重新计算的明细和命令行输出。完整分母、时间对照和适用条件见[实验指南](experiments/inquiry-guide.md)。

## 社会现场和制度对照

[V2.0 历史离线包](https://github.com/gehjaja/jushuo-simulator/releases/tag/society-v2.0.0) · [V2.0 的 100 种子实验报告](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society/report.md) · [分支明细](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society/pairs.csv)

![种子 42 的第 5 步，王浩有 34.8% 的把握相信停课，却认为同伴大都相信，因而选择缺席](experiments/society-preview.png)

**一条大家都怀疑的消息，能让所有人一起缺席吗？** 在早八剧本、种子 42 的第 2 步，30 人都认为停课的概率低于一半，30 人都选择缺席。在第 12 步，基准世界已经全员返课，同一世界仅关闭自主查证则仍全员缺席。打开[这组对照](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society/morning-script/comparison.md)，或把[回放文件](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society/morning-script/comparison.json)导入「社会实验室 → 实验存档」。

- 在「社会现场」选一名居民，查看事实、听闻、个人判断、群体预期和行动。打开档案，可以拖动个人轨迹并回到任一步。
- 在「消息溯源」打开五人同源示例，区分转述人数与原始来源。「关系演化」记录背叛、结盟、组织分合、换届和排斥。
- 在「剧本库」选择七个社会实验、早八或自定义议题。可从个人收件箱开局，也能切换神明模式干预。
- 在「平行世界」对照信息公开、核验机构和短期记忆，或切换到群体预期依据、认知与传播、剧本变量。批量复核可筛选种子并重建四条时间线。

**想自己玩一局？** 打开 `/?society=morning&seed=1115&audience=neighbors&checking=0&t=2&resident=9`，或导入[第 2 步存档](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society-player/start.json)并扮演赵一诺。让她自己决定是否上课，只选择一次「私下查证」，提交后结束扮演，拖到第 12 步。再试一次「保持沉默」。[两条时间线和换人复核](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society-player/report.md)保留了每一步的结果。

同一批 100 个种子中，64 个基准世界曾出现全员不信却缺席，第 12 步仍如此的有 0 个。关闭自主查证后，第 12 步有 80 个世界仍如此。这个结果依赖初始发言、从众权重、查证和决策规则，只说明本模型中的可能性。

**消息先在小范围流传，还能扩散到全员吗？** 在 1,000 个新种子的局部首发实验中，默认查证倾向下没有一个世界在第 12 步全员不信却缺席。关闭自主查证后有 34 个，若开局就发给全体则有 787 个。[首发范围复核报告](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society-confirm/report.md)给出了逐种子对照和统计区间。点击「剧本库 → 局部首发对照」即可复盘[种子 1115](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society-confirm/example.md)。

**居民从哪里猜出别人相信什么？** 全体首发、关闭自主查证后，在原 100 个种子中，参考发言和行动时有 80 组在末步全员不信却缺席。只参考发言时有 8 组，只看行动和两者都不看时各为 0 组。[逐项对照](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society-signals/report.md)中也有[方向相反的例子](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/society-signals/reverse.md)。可在「平行世界 → 群体预期依据」同步回看四条曲线。

```sh
npm ci
npm run dev
npm run society
npm run audit:society
npm run society:reach
npm run society:confirm
npm run society:signals
npm run society:player
```

需要 Node.js 22.18 及以上。网页入口为 `/?society=morning`，直接扮演用 `/?society=morning&resident=4`，直接对照用 `/?society=morning&compare=script`。`npm run build` 同时生成两套离线入口。项目保留原有传播实验的包版本和存档格式，两个实验室分别保存进度。以下为传播实验的历史结果与复现说明。

## 传播实验 v3 · 不同居民知道不同的事

[下载离线包](https://github.com/gehjaja/jushuo-simulator/archive/refs/tags/society-v2.0.0.zip)　[操作与复现](experiments/knowledge-guide.md)　[完整实验报告](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/knowledge/report.md)　[换序检查](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/robustness/report.md)

**传言可以由局部消息和居民已有的日程知识组合产生。** 在 1,000 对新种子中，逐项分配、半数知情时，篡改倾向由 20% 调到 80%，“学校取消夜跑”的传出率由 0.3% 升到 1.8%。没有任何居民知道日程时，两侧均未生成该说法。活动名和处置词都来自可见配置。这些数字只描述这套模拟。

| 新种子 100–1099，每项活动的事前知情范围 | A · 20% | B · 80% | 仅 A | 仅 B | 均有 | 均无 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 无人知情 | 0 | 0 | 0 | 0 | 0 | 1000 |
| 整份分给相同的 15 人 | 3 | 14 | 0 | 11 | 3 | 986 |
| 逐项分别分给 15 人，主检验 | 3 | 18 | 0 | 15 | 3 | 982 |
| 全部 30 人知情 | 8 | 25 | 2 | 19 | 6 | 973 |

主检验的差值为 **+1.5 个百分点**，配对双侧精确 McNemar 检验 p ≈ 0.000061。两臂 95% Wilson 区间分别为 0.10%–0.88% 和 1.14%–2.83%。另外 100 对旧种子用作复核，逐项半数知情时为 0/100 和 2/100。两个种子区间分别报告。不同知情条件下使用相同的种子，不能按独立实验合并。

- B 传出该说法的 18 个世界中，有 16 个世界出现了事前不知道夜跑的收件人，4 个世界有这类收件人再传，12 个世界有这类收件人在终局保留该说法。保留不等于认同。
- A、B 共 21 次命中，分别仅移除首位推断者的夜跑日程后，目标说法全部消失。B 的 18 次重跑中，有 12 次该步的影响为“所在场地全面停用”，另 6 次为“学校取消体能训练”。[种子 216 的单项干预](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/knowledge/examples/primary/relaxed.without.comparison.json)列出首次决策分歧。
- [移除后的失真率分解](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/robustness/interventions.md)显示，14 次重跑出现额外时间偏差，平均失真率升高。另 7 次改成了取消体能训练，平均失真率持平。21 次重跑的投递路径都与各自的原始分支相同。这是对已命中分支的事后检查。
- 补充检查枚举同地同时的两项活动与三个处置词的 12 种排列。各排列 A 为 2–6/1000，B 为 18–25/1000，所有排列都是 B 更多。没有一个种子在全部排列下都命中。该检查在查看主检验后增加，未据此改变主检验。

```sh
npm run knowledge
npm run audit:knowledge
npm run knowledge -- --seed 216 --mode independent --coverage 50
npm run robustness
```

「知情实验」展示七档比例、两种分配方式、配对计数、全部推断和单个种子复盘。使用 `?knowledge=holdout&mode=independent&coverage=50&seed=216&arm=B` 可打开此例。点击「自定义实验」可修改事件和日程，或导入自己的场景。新建世界也能逐项指定居民。

[事前方案](experiments/knowledge-protocol.md) · [事后补充检查](experiments/knowledge-diagnostics.md) · [逐对表格](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/knowledge/pairs.csv) · [核验结果](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/knowledge/audit.json) · [旧版端点基准](benchmarks/v2/README.md)

## v2 · 移除专用推断后的 100 对复核基线

> 今晚八点天文社试拍星空，只关闭操场看台灯十分钟

**仅有这条通知时，两个分支均未产生“学校取消夜跑”。** 两臂都有居民把局部关灯扩大为“所在场地全面停用”。原文和封闭规则的词表没有“夜跑”，默认模型没有办法凭空创造这项活动。提高篡改倾向让每一对的平均失真率都上升，但没有产生这个特定结论。

每组沿用旧版的 100 个种子 0–99，30 人青禾校园，14% 有向关系密度，林知夏在 T+00 投放。18:00 起每步 10 分钟，共 12 步。每个种子从同一个 T+00 克隆，只改变篡改倾向。命中要求新说法实际投递到另一人，同一世界只计一次。

| 条件 | A · 20% | B · 80% | A 平均失真 | B 平均失真 |
| --- | ---: | ---: | ---: | ---: |
| 仅原通知 | 0/100 | 0/100 | 11.06% | 27.91% |
| 加入公开日程 | 1/100 | 2/100 | 10.97% | 27.68% |
| 日程错时 | 0/100 | 0/100 | 11.06% | 27.91% |
| 保留日程、禁用后果推断 | 0/100 | 0/100 | 11.06% | 27.91% |
| 文化馆活动迁移 | 1/100 | 2/100 | 10.97% | 27.68% |

日程组给每位居民相同的四条事前活动记录。夜跑和体能训练同一时刻在操场进行，另两条在其他时刻或地点。当场地中断被夸大时，居民可能把一项已知活动与“取消、推迟、调整”中的一个词组合。A 有 17 个世界把推断列入候选，5 个实际选中，只有种子 44 传出夜跑取消。B 对应 42 个、13 个，种子 80 和 94 命中。两臂均命中 0 对，均未命中 97 对。只有三对结果不同，无法判断提高篡改倾向是否稳定增加这个具体说法。

文化馆组使用自定义事件和日程，追踪“文化馆取消合唱排练”。场景的候选数、顺序和随机流与日程组相同，命中种子也相同。这显示已知概念能在其他场景中重新组合。五组共用种子，不能视为 500 个独立样本，结果也不能外推到真实人群。旧版专用推断的 39/100 与 96/100 仅保存在历史基准中。

- [预先记录的实验方案](experiments/protocol.md)、[旧版种子与结果](benchmarks/v1/sensitivity.json) 和 [基准生成方法](benchmarks/v1/README.md)
- [完整报告与全部命中路径](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/study/report.md)、[逐条件汇总](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/study/summary.json) 和 [独立核验结果](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/study/audit.json)
- [主检验配对数据](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/study/primary/pairs.csv)、[日程组配对数据](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/study/agenda/pairs.csv) 和 [种子 80 的双分支详情](https://github.com/gehjaja/jushuo-simulator/blob/society-v2.0.0/results/study/agenda/seed-80/comparison.json)

## 复现五组基线和开放事件

使用 Node.js 22.18 及以上版本。纯内核、CLI、批量实验、独立核验和单元测试只使用 Node 内置模块。在项目根目录执行以下命令。

```sh
npm run study
npm run audit
npm run experiment -- --seeds 100
```

- `npm run study` 等价于 `node scripts/study.ts`。种子按顺序读取自旧版报告。主检验核对旧版 T+00 配置、居民、边、原文和投放消息的 SHA-256 摘要。其余条件逐个核对同种子下的居民和网络。所有分支均校验完整快照和中点回放。支持 `--out 目录`。
- `npm run audit` 直接解压上一步的完整世界记录，不加载仿真内核。独立扫描投递原文及槽位，按整数基点重算失真度，并核对父子链、到达率、整句命中和传播。自定义目录可用 `npm run audit -- --dir 目录`。
- `npm run experiment -- --seeds 100` 在 `results/` 生成一个演示种子的双份快照和对照报告，另生成主检验的 100 对结果。`--seed` 只改变单次演示种子。`--seeds N` 固定使用 0 到 N−1，最多 10,000 对，默认只跑单次实验。自定义参数默认写到 `results/custom/`，用 `--out` 将不同场景分别保存。

| 文件 | 内容 |
| --- | --- |
| `results/study/report.md` | 五组配对结果、演化阶段、其他说法和全部命中路径 |
| `results/study/summary.json` 和 `audit.json` | 可复算的汇总与独立核验 |
| 各条件中的 `scenario.json` | 可再次导入的实验输入，包括独立的观察词句 |
| 各条件中的 `pairs.csv` 和 `sensitivity.json` | 逐种子数值与完整结果，含新影响分布、候选权重和首次命中路径 |
| 各条件中的 `worlds.ndjson.gz` | 100 行 gzip 压缩的 UTF-8 JSON，每行包含 `seed`、`baseline` 和 `relaxed` 两个完整快照 |
| `baseline.snapshot.json` 和 `relaxed.snapshot.json` | 单组实验的可导入完整快照 |
| `comparison.json` | 规则、趋势、首次分歧、转折点与追踪结果 |

完整快照可通过 CLI 按种子单独重建。例如日程组种子 80 的 B 分支中，韩松在 T+02 把局部关灯改成场地全面停用，程野在 T+03 结合日程传出取消夜跑。林知夏 → 韩松 → 程野 → 刘扬是第一次投递路径，终局共有 11 人收到过，7 人的记忆仍保留该说法。

```sh
npm run experiment -- --scenario experiments/campus-agenda.json --seed 80 --out results/seed-80
```

## 自定义任意事件

```sh
npm run experiment -- --event '明早港口检查，部分泊位需要预约' --target '所有泊位' --seeds 100 --out results/harbor
npm run experiment -- --scenario experiments/culture.json --seeds 100 --out results/culture
npm run experiment -- --scenario experiments/custom.json --seeds 100 --out results/market
```

`--event` 接收自然语言，`--scenario` 接收 JSON。两者选一个。场景文件中 `event` 可为原文或四槽位对象。`text` 可保留人工核对的原文。`source` 是从 0 起的居民编号。`config` 指定世界与公开日程，`rules` 指定 A 的规则，B 继承它并用 `mutationB` 替换篡改倾向。`target` 在投放前被拆出，仅用于结果统计。`--target` 可覆盖它。

```json
{
  "config": {
    "name": "海港社区",
    "template": "community",
    "population": 30,
    "duration": 12,
    "agenda": [
      { "time": "周六", "venue": "南港", "organizer": "航运社", "activity": "环岛游" }
    ]
  },
  "source": 2,
  "event": {
    "time": "周六",
    "location": "南港东区",
    "event": "航道维护",
    "impact": "仅关闭一个泊位两小时",
    "modifiers": []
  },
  "rules": {
    "mutation": 0.2,
    "evolution": {
      "weights": { "scope": 2, "consequence": 1, "time": 1, "place": 1, "omit": 1, "qualify": 1, "assert": 1 },
      "responses": ["取消", "改期", "调整"],
      "qualifiers": ["听说", "刚刚收到消息"],
      "substitutions": [
        { "name": "夸大时长", "slot": "impact", "find": "两小时", "replace": "一整天", "weight": 1 }
      ]
    }
  },
  "mutationB": 0.8,
  "target": "航运社取消环岛游"
}
```

追踪词句不影响世界状态。也可用 `impactTarget` 要求完整影响槽位精确相等，与 `target` 互斥。把结论写进 `substitutions` 是定向干预，报告会标注首次直接产生的自定义替换。若目标是检验自然演化，建议同时检查规则词库、前置日程与完整路径。五组标准对照均禁用自定义替换并关闭模型。

## 在网页中操作

[下载离线包](https://github.com/gehjaja/jushuo-simulator/archive/refs/tags/society-v2.0.0.zip)，解压并打开 `dist/jushuo.html`。脚本、字体、图标与图形都已内嵌。需要开发环境时执行以下命令。

```sh
npm ci
npm run dev
```

开发服务器默认位于 [localhost:3000](http://localhost:3000/)。可用 `npm run dev -- --port 5173` 切换端口。`npm run build` 执行类型检查、生产构建和离线打包。`dist/index.html` 需经静态服务器访问。浏览器阻止本地 HTML 时可用 `npm run preview`。

1. **观察单次传播**　示例从 T+05 暂停。底栏支持回到起点、暂停、单步、0.5× 至 8× 和拖动时间轴。空格播放或暂停，右方向键单步。点击头像查看信念、待处理消息、已知日程、性格和关系。传播动态提供逐跳路径、各收件人、决策概率、候选权重与抽样值。
2. **创建世界与投放**　从世界菜单或世界存档选择校园、社区模板，调整人口（2–120）、种子、关系密度、时段和总步数（1–120）。可选填最多 32 条公开日程，选择整份或逐项抽样，也可以手动指定知情名单。每个世界最多投放 32 个事件。自然语言预览按标点、时间、常见地点和原文中提及的日程词汇解析。复杂叙述或陌生领域请切换到结构化模式核对。缺失槽位可填“未说明”。
3. **调整规则**　在“传播规则”或“创建分支”里展开“谣言演化规则”。可设置每条权重、处置词和修饰词，增加逐字替换，单独导入导出 `evolution.json`。在任意已运行时刻克隆，保留该步及之前的投放、规则、记忆和输出。回看时编辑自动生成分支。
4. **比较两条分支**　“分支对照”按各自记录和规则推到终点，保留实验室当前进度。可以交换两侧、比较曲线、首次决策差异与版本。点击“追踪说法”修改统计目标。不同种子、事件、日程或模型记录会有提示。
5. **复跑 100 对**　点“100 组实验”，可选择当前分支或五个预设。在“实验条件与场景文件”中导入 CLI 的场景 JSON。仅当单事件在起点投放、所有干预都在起点、两侧只改变篡改倾向或规则相同时，才能无损导出简化场景。更复杂的分支可导出批量结果中的两条命令记录。点击任意种子查看指标、下载快照或追溯首条命中。“保存这组并对照”会在当前浏览器另建一组可回放的分支。展开演化过程查看候选与新增说法分布。
6. **保存与导入**　在模拟实验中，顶部按钮导出当前光标位置的 `snapshot.json`。“世界存档”可导出分支最新进度或导入完整快照。网页把精简命令、分支和光标保存在当前浏览器。浏览器可能限制离线页面的本地存储，请在更换设备或清除数据前导出文件。

可在实验室地址后附加 `?study=primary` 打开主检验，或用 `?study=agenda&seed=80` 选中公开日程组种子 80。这两种基线链接只支持预设名与 0–99 的种子，不携带本地实验数据。

演示种子 `20250204` 沿用旧版，未纳入 100 对。新规则下两臂均未传出取消夜跑。T+02 许言的决策首先出现差异，A 原样转述，B 发生时间偏移。终局 A 到达 27 人、失真率 20.84%、5 个版本，B 到达 26 人、失真率 38.25%、15 个版本。

## 内核与视野边界

| 文件 | 职责 |
| --- | --- |
| `src/core/world.ts`、`random.ts` | 世界配置、模板、定向边、个人属性和可复现的随机流 |
| `src/core/slots.ts`、`content.ts` | 原始文本、四个核心槽位、修饰词及失真 |
| `src/core/evolution.ts` | 演化配置、日程校验、候选生成和加权选择 |
| `src/core/isolation.ts`、`decision.ts` | 收件和记忆归属检查、只读投影、个人判断 |
| `src/core/engine.ts`、`step.ts` | 注入、规则修改、先决策再统一提交、可选模型 |
| `src/core/snapshot.ts`、`history.ts` | 任意已运行时刻的回放、克隆、导入校验和旧版历史转换 |
| `src/core/metrics.ts`、`report.ts`、`experiment.ts` | 观察者统计、关键路径、分支差异、共享对照报告与默认实验 |
| `src/core/observation.ts`、`batch.ts` | 只读观察目标、更换随机种子、逐种子统计和配对汇总 |
| `src/core/knowledge.ts` | 日程名单校验、随机分配与实际知情人核对 |
| `src/coverage.ts`、`coverage-run.ts`、`coverage-stats.ts` | 固定投放、单项干预、配对统计与区间 |
| `src/custom-study.ts`、`src/ui/knowledge-worker.ts` | 浏览器自定义实验分批计算、内嵌后台线程与进度 |
| `scripts/knowledge.ts`、`audit-knowledge.ts`、`robustness.ts` | 知情实验、单对复盘、独立核算与换序检查 |
| `src/conditions.ts` | 跨网页与 CLI 共用的场景格式和五组条件 |
| `scripts/study.ts`、`audit-study.ts` | 配对实验及独立读取存档的核验程序 |
| `src/lab.ts`、`src/App.tsx`、`src/ui/` | 多世界工作区、时间轴、关系图、抽屉与对照 |

`decide(inbox, beliefs)` 只有两个参数。引擎按接收者和事件分批，检查每条消息和上一份记忆是否归属于本人，逐字段生成无共享对象的副本并递归冻结。收件包含当次收到的文本、槽位、发送者与跳数。信念包含个人特征、情绪、既有判断、自己的有向联系人、个人已知日程、可用规则和本地随机输入。决策看不到全局事件表、原始版本指针、观察词句、观察者传播链或其他人的收件箱和信念。模型钩子经过相同边界。此限制约束数据流，外接的 JS 代码仍须由运行者信任。

每步先为所有居民生成决策，再统一入账。新消息下一步才处理，避免按居民遍历顺序串发。每人对同一事件最多主动传播一轮，重复收件时更新判断或质疑止损。全局消息按 `parent` 构成版本树，每次投递携带 `hop` 和 `chain`，观察者可据此逐跳核对。个人信念跟踪自己采信的输入，允许它与自己对外传播的措辞不同。

每个独立随机流由种子、居民编号、当步本人的收件批次序号和步号派生。一个居民的随机消耗不会推进另一人的流。运行中插入该居民未见的其他事件也不会因全局事件编号改变其抽样。投放、规则修改、个人判定和模型输出均有记录。

### 规则与权重

属性与个人概率均在 0–1 之间，公式结果截断到该区间。多个来源同时到达时，先按本地信任、权威印象、从众、怀疑、同版支持和修饰词负担评分。无反向关系时，居民对发送者采用默认信任 0.48 和权威印象 0.32。存在多种说法时增加质疑概率。每次抽样值小于相应概率即触发。

| 判定 | 主要计算 |
| --- | --- |
| 质疑 | `0.36 × 怀疑 + 0.32 × (0.52 − 确信度) + 冲突加成 − 0.055`，冲突加成为 0.23 |
| 转发 | `转发意愿 × (0.50 + 0.55 × 外向 + 0.35 × 确信度 + 0.24 × 情绪 + 0.025 × 利益)` |
| 篡改 | `篡改倾向 × (0.34 + 0.76 × (1 − 诚实) + 0.56 × 情绪 + 0.04 × 利益)` |
| 权威 | `0.36 × 权威权重 × 从众 × 权威印象` 加到来源评分 |
| 记忆 | 保留既有判断的比较值增加 `0.04 × 记忆` |

事件源在转发意愿非零时原样投递给至多 4 个联系人。居民优先选择自己信任的联系人，排除发件人及敌对边。只在确实存在反向边时更新接收者对发送者的信任。主驱动属性包括外向、怀疑、从众、诚实、情绪敏感，记忆和利益为弱权重。

### 一次改写如何产生

当居民已决定传递并触发个人篡改判定时，先根据实际收到的版本和自己的日程，构造适用规则集合。从中按相对权重抽取一项。若一条规则有多个可行结果，等分该规则自己的概率区间。多提供几种活动或处置词不会增加抽中整条后果推断规则的概率。每条权重为 0–100 的整数，默认 1，0 为禁用。没有可用规则时原样转发。

| `rules.evolution.weights` 键 | 名称 | 默认作用 |
| --- | --- | --- |
| `scope` | 范围扩大 | 将部分、少数等量词放大，或将具体场地局部、短时的中断说成整个场地停用 |
| `consequence` | 后果推断 | 仅在收到大范围场地中断说法时，用已知组织者、处置词和一项匹配活动组合新影响 |
| `time` | 时间偏移 | 将已知时间转述为另一天 |
| `place` | 地点泛化 | 将明确地点模糊成“附近区域” |
| `omit` | 省略细节 | 删除具体影响 |
| `qualify` | 修饰膨胀 | 从 `qualifiers` 中添加一个当前版本没有的修饰词 |
| `assert` | 断言强化 | 删去“可能”“预计”等限定语，把推测说成断言 |

- `config.agenda` 每条只含 `time`、`venue`、`organizer`、`activity`。创建世界时只向知情居民写入独立副本。省略 `config.knowledge` 时全员知情。时间按字面完全相同匹配，消息地点须等于日程场地或以它开头。例如“南港东区”可匹配“南港”。不进行地理或同义词推理，“20:00”和“今晚八点”也不会自动对齐。
- `responses` 和 `qualifiers` 各支持 1–12 个不重复词条。`substitutions` 最多 24 条，每条通过 `slot` 指定四个核心槽位之一，在槽位中查找 `find`，把所有匹配字串替换为 `replace`。`weight` 与内置规则一起参与抽样。按字面处理，不执行脚本或正则表达式。
- 拒绝未知配置字段和越界权重。操作记录保留内容、活动和原因，`log[].evidence.evolution` 保留抽样值、可用规则及权重、选中项和选择细节。空集合也会留下记录。追溯时按当步权重和候选数量复算条件概率。例如种子 80 的程野有 5 个等权候选，后果推断下有 2 个活动与 3 个处置词。给定这次已决定改写，抽到“取消夜跑”这一个组合的概率为 1/30。只对选择了改写的居民抽取规则。
- 内置范围扩大和断言强化采用有限的中文词表，地点与时间解析也只是启发式。其他语言或未覆盖语义可直接提供四个结构化字段、对应词库与逐字替换规则。是否产生某个新概念受这些输入限制。

### 统计口径

- 到达率按去重接收者除以总人口，包含事件源。
- 槽位偏离度是 `event`、`time`、`location`、`impact` 中不同字段的比例。
- 单次失真度为 `0.70 × 槽位偏离度 + 0.20 × clamp(修饰词净增数 / 4) + 0.10 × clamp(hop / 10)`，其中 `clamp` 将值限制到 0–1。原样转述也有小幅距离项。平均失真率和平均槽位偏离度对所有实际投递求均值，排除根消息。
- 版本按核心槽位和修饰词集合归并，不因传播路径不同产生新版本。频次含根消息，版本树变异占比统计非根投递中异于根版本的比例。
- 信任度为全网有向边的均值，变化相对初始网络。其他指标按当前选中的事件统计。
- 同初始条件下的首次决策差异按步号、居民编号比较行动、投递对象与版本。若多个居民在同一步分化，取编号最小者。仅天文社原文默认使用历史观察口径，在事件或影响槽位寻找明确的肯定说法。
- 其他场景默认追踪新增说法。事件或影响任一槽位变为新的、非空的内容即可计入，排除单纯省略。此时人数是所有新增说法的去重人数，首条路径只展示首次出现的说法。
- 自定义追踪在 `event` 或 `impact` 中查找连续字面文本，否定和疑问句中的同一词句也会匹配。收到人数以历史投递去重，保留人数统计当前 `beliefs` 所指消息仍匹配的居民。个人可以保留一条待核实的说法，两个数字都不能代表实际认同人数。
- 批量结果按世界等权，已在投放时出现的目标单独计为 `initial`。命中、再传、保留分别记为 `hit`、`relayed`、`retained`。`expanded` 表示该世界发生过范围扩大，`considered` 表示推断进入过改写候选，`inferred` 表示成功投递过推断。各指标都在单个世界内去重。

### 快照与外接模型

显式设置知情分配的快照使用 `jushuo/3`，其他世界仍使用 `jushuo/2`。两者均包含配置和种子、当前规则、分支来源、居民状态、有向关系、事件、消息树、决策日志和有序命令。导入时从配置重跑命令，用已记录的模型输出重建状态，逐项核对后才载入。校验针对回放一致性，不能证明文件来源。单个导入文件上限为 32 MB。

可以导入 `jushuo/1` **完整快照**。导入时重算个人判定和投递关系，在原本触发改写的位置读取旧版存下的措辞，标记为 `archive` 并核对旧版所有字段。原有历史可以回放，之后的推进使用新规则。从 T+00 克隆可重算整个实验。模型记录与旧版措辞不能跨种子套用，批量对照会拒绝包含这些记录的分支。旧版浏览器精简记录没有实际措辞，无法恢复旧版改写。v3 优先读取 `jushuo:workspace:v3`，首次使用时可读取同一来源下已有的 `jushuo:workspace:v2`。之后只写 v3，保留 v2 原记录。v1 浏览器记录请用旧版导出完整快照后导入。

`stepWithModel(world, model)` 只对拥有至少 5 条出边、已决定向他人转述的非源头居民调用异步插件。插件接收本地收件与信念，可返回 `null` 沿用规则，也可返回 `{ content, reason, raw? }` 调整措辞。引擎保留收件人、传播链和决策时序。整步模型输出齐全后才提交，调用失败不会写入半步状态。回放不访问端点。网页后续推进使用内置规则。

`src/plugins/chat.ts` 提供可选的 Chat Completions 兼容适配器。仅在明确运行下面的命令时，把入选居民收到的消息、个人属性、当前规则与相关来源的本地印象发送到指定服务。请确认服务适合处理实验数据，模型调用可能计费。

```sh
export JUSHUO_ENDPOINT=http://127.0.0.1:11434/v1/chat/completions
export JUSHUO_MODEL=your-model
# 如服务需要认证，请在当前环境另行设置 JUSHUO_API_KEY
npm run model -- --steps 3 --out model.snapshot.json
```

也可通过 `--in snapshot.json` 接续非终局存档。远程端点须使用 HTTPS。原始回复内容写入快照，服务密钥不会写入快照或发送给网页。默认实验无需这些环境变量。

## 验证

```sh
npm test
npm run check
npm run format:check
npm run test:e2e
```

浏览器测试会先构建，再用 Playwright 在 4173 端口检查生产版。优先使用 `CHROMIUM_PATH` 或 `/usr/bin/chromium`。若没有兼容的 Chromium，可用 `npx playwright install chromium` 安装测试浏览器。离线测试在断网的空文档中载入单文件 HTML，检查无外部请求，核对浏览器和 Node.js 的完整终局快照，并复跑 100 对文化馆场景。网页测试也核对主检验、导入场景的逐种子结果、知识移除、停止计算、历史迁移、移动端和无障碍。生成知情实验结果后可另用 `npm run verify:offline` 断网重跑两组全部 13,200 对，逐行比对 CSV 和网页内置汇总。

## 发布和验证 GitHub Pages

公开站点使用 `gh-pages` 分支的根目录。源码位于 `main`。执行 `npm ci` 和 `npm run build:pages` 生成 `dist/pages/`，再运行 `npm run verify:pages`。这个检查在本机模拟项目子路径，覆盖桌面和手机宽度、互动教室、消息来路、结局切换、两个实验室之间的切换、刷新、样本库、批量重算与居民入口。

更新站点时，将 `dist/pages/` 中的文件（含 `.nojekyll`）提交到 `gh-pages` 分支根目录。只更新 `main` 不会更换线上版本。GitHub Pages 部署成功后，运行 `npm run verify:pages -- --live` 可用新的浏览器会话检查公开网址。浏览器检查需要 Chromium。

## 贡献者

- [gehjaja](https://github.com/gehjaja) · 项目维护者
- OpenAI Codex · AI 辅助贡献，参与项目文档整理与许可信息核对。

## 许可证

本项目的原创代码采用 [MIT 许可证](LICENSE)。使用、修改或分发代码时，请在所有副本或实质性部分中保留版权声明和许可声明。

模拟引擎、规则编辑器和实验工具的原创代码适用本许可。第三方数据集、外部模型服务和用户导入的实验材料仍受各自许可或使用条款约束。
