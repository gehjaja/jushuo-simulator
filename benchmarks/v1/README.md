# 沿用的 v1 基准

`sensitivity.json`、`comparison.json` 和两份 `*.snapshot.json` 从上版发行包 `jushuo-v1.zip` 的 `results/` 原样保留。`sensitivity.json` 给出待复跑的 100 个种子、原有两组篡改倾向及旧规则观察结果。两份完整快照属于独立的演示种子 20250204，只用于回放兼容性测试。

版本更新前，以旧版代码重新运行全部 100 对，逐一验证历史命中记录。对每个种子从 T+00 提取以下 JSON，在 UTF-8 编码下计算 SHA-256 并按种子顺序保存到 `initial.json`。

```js
JSON.stringify([world.config, world.residents, world.topics, world.messages])
```

两臂使用的这四项输入完全相同。规则另行核对，避免把待干预的篡改倾向和两个版本的规则格式一并纳入摘要。再次从旧版发行包解压独立重算时，200 个分支的 T+00 摘要全部匹配，历史命中数为 A 39、B 96。

旧版代码不参与新版的任何演化。`npm run study` 只读基准，默认写入 `results/study/`。复核此基准时可使用以下校验值。

| 文件 | SHA-256 |
| --- | --- |
| `jushuo-v1.zip` | `0d14cfe9716903443f1680addad26e4ec652c375ebd02308da0cd015d1c14c04` |
| `sensitivity.json` | `042281f0f171a46033725bb2cef2cb0baaf0a21c80e5f59a5179c60143b94e2b` |
| `initial.json` | `9327f1dd27727923b989659d379be58f9f4e5f54bd6644b33371fb8743fa1a05` |
