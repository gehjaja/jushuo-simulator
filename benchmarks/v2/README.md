# v2 端点基准

`endpoints.json` 在 v3 批量实验运行前，从已发布 v2 的 `results/study/{primary,agenda}/worlds.ndjson.gz` 逐行提取。两组均为种子 0–99，分别对应 v3 的 0% 和 100% 知情端点。每个种子各存一条 A、一条 B 的轨迹摘要。

- `source` 是原始 gzip 文件字节的 SHA-256 摘要。不同版本的压缩器可能产生不同压缩字节。
- `seeds[].baseline` 与 `seeds[].relaxed` 是完整终局世界移除 `config` 和 `format` 两个字段后，按原始字段顺序用 `JSON.stringify` 编码的 UTF-8 字节的 SHA-256 摘要。原始配置已由新实验显式替换为日程分配配置，其他字段必须一致。摘要覆盖居民及其实际已知日程、关系、命令、全部消息、信念、抽样证据和日志。
- `npm test` 重新运行 v2 的五组实验，并核对其中两组的全部 400 个终局摘要。`npm run knowledge` 使用同一份静态基准核对新的端点。如果不一致，运行中断，不更新基准。

原始压缩文件摘要为

```text
primary  be3d3ca5ce58ca9eff7202b7bbb070ca43dca35c6b0f3b4c6608e608ff0f9c9e
agenda   cc1e105289f4f28d3f6c749f081b6788378067e8d561cced3d83672a16281402
```
