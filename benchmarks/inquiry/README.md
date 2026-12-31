# 一人查证的逐种子数据

这里保留 V2.1「已完成实验」读取的原始 CSV。每一行代表同一种子、同一环境下的四种选择。共 7,100 行、2,100 个不同的随机种子。每个文件都有 66 列，均为整数或空值。实验结果仅描述这版模型。

| 文件 | 种子范围 | 生成位置 |
| --- | --- | --- |
| [replication.csv](replication.csv) | 0–99 | `results/inquiry` |
| [confirmation.csv](confirmation.csv) | 30000–30999 | `results/inquiry` |
| [fixed.csv](fixed.csv) | 40000–40999 | `results/inquiry-sensitivity` |
| [resume.csv](resume.csv) | 同上，查证时恢复自主查证 | 同上 |
| [pressure.csv](pressure.csv) | 同上，查证时社会压力减半 | 同上 |
| [peers.csv](peers.csv) | 同上，查证时停止用发言和行动更新群体预期 | 同上 |
| [quiet.csv](quiet.csv) | 同上，查证时停止自主分享 | 同上 |
| [natural.csv](natural.csv) | 同上，从开局允许自主查证 | 同上 |

共同设定为 30 人校园、早八、局部首发。查证人为 9 号，议题 0，在第 2 步结束时固定历史，第 12 步观察缺席人数。A 沉默一步，B 仅本人看，C 口头转告，D 带签转发。除 natural 外，所有环境前两步均关闭自主查证。完整定义见[主实验方案](../../experiments/inquiry-protocol.md)和[补充实验方案](../../experiments/inquiry-sensitivity.md)。

- `seed, actor, topic, fork, tick, eligible` 分别是种子、居民编号、议题编号、分支时点、统计时点和是否符合查证条件。编号从 0 起算。未读组的四栏记录同一条无干预轨迹。
- A、B、C、D 各有六列。`acting` 为采取肯定行动的人数，`known` 为曾处理消息的人数，`doubt` 为相信程度低于一半却采取肯定行动的人数。`reached` 为本次回执或其后续转述累计到达的不同居民数，`held` 为当前记忆中持有本次签名的人数，`missing` 为此次查档时原件是否已缺失。
- 六对分支各有六列。以 `D_minus_C` 为例，首列是缺席人数净差。`_more` 和 `_fewer` 只统计两边都读过、方向相反的个人选择，`_exposure` 是只有一边读过的人数，`_exposure_net` 是这部分人的净贡献。净差等于 `more - fewer + exposure_net`。`_first` 为两边均已读的居民首次选择不同的步号，从未出现时为空。

`npm run society:inquiry` 和 `npm run society:sensitivity` 写入各自的结果目录，构建和复跑均不会覆盖这些固定文件。运行 `npm run verify:inquiry` 可在断网浏览器中核对内置 CSV、重算结果和命令行结果。详见[操作与复现](../../experiments/inquiry-guide.md)。
