// Recompute both archived blocks in the real offline UI. The short e2e suite
// uses a small input. This explicit release check compares every CSV column.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import type { KnowledgeSummary } from '../src/coverage-run.ts'

const { values } = parseArgs({ options: { out: { type: 'string', default: 'results/knowledge' } } })
const load = (file: string) => readFile(join(values.out, file), 'utf8')
const report: KnowledgeSummary = JSON.parse(await load('summary.json'))
const lines = (await load('pairs.csv')).trimEnd().split('\n')
const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 930 }, locale: 'zh-CN' })
  const errors: string[] = []
  let workers = 0
  page.on('worker', (worker) => {
    workers++
    if (!/^(blob:|data:)/.test(worker.url())) errors.push(worker.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function download(name: string) {
    const result = page.waitForEvent('download')
    await button(name).click()
    return readFile(await (await result).path(), 'utf8')
  }
  await page.context().setOffline(true)
  await page.setContent(await readFile('dist/jushuo.html', 'utf8'))
  await button('知情实验').click()
  await button('导出数据').click()
  assert.deepEqual(JSON.parse(await download('汇总 JSON')), report, '内置数据与 CLI 汇总不符')
  await page.keyboard.press('Escape')
  for (const [id, block] of Object.entries(report.series)) {
    const { start, count } = block
    await button('自定义实验').click()
    await page.getByLabel('起始种子').fill(String(start))
    await page.getByLabel('种子数量').fill(String(count))
    await button('开始实验').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 300000 })
    await button('导出数据').click()
    const data: KnowledgeSummary = JSON.parse(await download('汇总 JSON'))
    const csv = (await download('逐对 CSV')).trimEnd().split('\n')
    assert.deepEqual(data.series.custom, block)
    assert.deepEqual(data.examples.custom, report.examples[id])
    const expected = [
      lines[0],
      ...lines.filter((s) => s.startsWith(id + ',')).map((s) => 'custom' + s.slice(id.length)),
    ]
    assert.equal(csv.length, expected.length)
    csv.forEach((row, i) => assert.equal(row, expected[i], id + ' · CSV 第 ' + (i + 1) + ' 行'))
    await page.keyboard.press('Escape')
    console.log(id, '·', count, '个种子，', csv.length - 1, '对结果逐行一致')
  }
  assert.deepEqual(errors, [])
  assert.equal(workers, Object.keys(report.series).length, '离线版应为每组启动一个内嵌计算线程')
  assert.equal(page.workers().length, 0, '停止或完成后仍有计算线程')
  console.log('离线复核通过，无外部请求，已释放全部计算线程')
} finally {
  await browser.close()
}
