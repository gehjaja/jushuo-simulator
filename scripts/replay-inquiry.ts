import { readFile, stat, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { batchPoint, inquiryTable, summarizeInquiry } from '../src/society/inquiry-study.ts'
import { discrepancy, openRecipe, recipeLimit } from '../src/society/inquiry-recipe.ts'

async function run() {
  const {
    positionals,
    values: { out },
  } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } })
  if (positionals.length !== 1)
    throw new Error('用法为 npm run inquiry:replay -- 方案.json [--out 新文件.csv]')
  const input = positionals[0]
  if ((await stat(input)).size > recipeLimit) throw new Error('复核方案不能超过 2 MB')
  const { plan, left, right, expected } = openRecipe(await readFile(input, 'utf8'))
  const rows = Array.from({ length: plan.total }, (_, i) => batchPoint(plan, i))
  const mismatch = discrepancy(expected, rows)
  if (mismatch)
    throw new Error('结果不一致，首处差异在种子 ' + mismatch.seed + ' 的 ' + mismatch.field + ' 列')
  const result = summarizeInquiry(rows, left, right)
  if (out) await writeFile(out, inquiryTable(rows), { flag: 'wx' })
  console.log(
    plan.total +
      ' 组逐列一致，' +
      result.count +
      ' 组已读。' +
      right +
      ' 减 ' +
      left +
      ' 已读组平均差为 ' +
      (result.mean?.toFixed(2) ?? '无可用数据') +
      '。',
  )
}
try {
  await run()
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
