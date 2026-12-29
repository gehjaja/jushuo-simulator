import { parseArgs } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chatModel } from '../src/plugins/chat.ts'
import { restore, serialize } from '../src/core/snapshot.ts'
import { stepWithModel } from '../src/core/step.ts'
import { inject, createWorld } from '../src/core/engine.ts'
import { campusText, inRange } from '../src/core/world.ts'

async function run() {
  const { values } = parseArgs({
    options: {
      in: { type: 'string' },
      out: { type: 'string', default: 'model.snapshot.json' },
      steps: { type: 'string', default: '3' },
    },
  })
  const { JUSHUO_ENDPOINT: endpoint, JUSHUO_MODEL: model, JUSHUO_API_KEY: apiKey } = process.env
  if (!endpoint || !model) throw new Error('启用可选插件需设置 JUSHUO_ENDPOINT 和 JUSHUO_MODEL')
  if (values.in && resolve(values.in) === resolve(values.out)) throw new Error('输出路径应与输入快照不同')
  const request = chatModel({ endpoint, model, apiKey })
  let world = values.in ? restore(await readFile(values.in, 'utf8')) : inject(createWorld(), campusText)
  const stop = Math.min(world.config.duration, world.tick + inRange(Number(values.steps), 1, 120))
  let calls = 0
  while (world.tick < stop) {
    const previous = world.commands.length
    world = await stepWithModel(world, request)
    calls += world.commands.length - previous
  }
  const json = serialize(world)
  restore(json)
  await writeFile(values.out, json)
  console.log('已保存', values.out, '· 当前步', world.tick, '· 新增模型调用', calls)
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : '插件运行失败')
  process.exitCode = 1
})
