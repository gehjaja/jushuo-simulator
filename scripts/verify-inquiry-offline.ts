// Open the file users receive with networking disabled. All comparison inputs
// and expected CSV files come from the independently run command-line studies.
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { advance, createSociety } from '../src/society/engine.ts'
import { planFor } from '../src/society/inquiry-catalog.ts'
import { openRecipe } from '../src/society/inquiry-recipe.ts'
import { defaultInquiry, saveInquiry } from '../src/society/inquiry-record.ts'

const {
  values: { quick, root },
} = parseArgs({
  options: {
    quick: { type: 'boolean', default: false },
    root: { type: 'string', default: '.' },
  },
})
const base = join(root, 'results/inquiry'),
  sensitivity = join(root, 'results/inquiry-sensitivity')
const text = (file: string) => readFile(file, 'utf8')
const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, locale: 'zh-CN' })
  const failures: string[] = []
  let workers = 0,
    checked = 0
  page.on('worker', (w) => {
    workers++
    if (!/^(blob:|data:)/.test(w.url())) failures.push(w.url())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) failures.push(r.url())
  })
  page.on('pageerror', (err) => failures.push(err.message))
  await page.context().setOffline(true)
  // Test the shipped bytes in a blank document. Managed browsers can
  // prohibit navigation to file: URLs even in an offline context.
  await page.setContent(await text(join(root, 'dist/society.html')))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  let lastDownload = 0
  async function save(name: string) {
    // Chromium limits the number of downloads initiated within one second.
    const remaining = lastDownload + 150 - Date.now()
    if (remaining > 0) await delay(remaining)
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()])
    lastDownload = Date.now()
    return text(await file.path())
  }
  async function upload(file: string) {
    await button('实验存档').click()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'inquiry.json', mimeType: 'application/json', buffer: Buffer.from(file) })
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.deepEqual(JSON.parse(await save('导出查证回放')), JSON.parse(file))
  }
  for (const key of ['reverse', 'offset', 'temporary', 'inquiry']) {
    await upload(await text(join(base, key + '.json')))
    assert.equal(await save('查证报告'), await text(join(base, key + '.md')))
    assert.equal(
      await save('逐人 CSV'),
      await text(join(base, key === 'inquiry' ? 'people.csv' : key + '.csv')),
    )
    assert.equal(await save('逐步 CSV'), await text(join(base, key + '-steps.csv')))
    console.log(key, '回放、个人判断和时间线一致。')
  }
  const batches = [
    [base, 'replication', 0, 100, 'keep'],
    [base, 'confirmation', 30000, 1000, 'keep'],
    [sensitivity, 'fixed', 40000, 1000, 'keep'],
    [sensitivity, 'resume', 40000, 1000, 'resume'],
    [sensitivity, 'pressure', 40000, 1000, 'pressure'],
    [sensitivity, 'peers', 40000, 1000, 'peers'],
    [sensitivity, 'quiet', 40000, 1000, 'quiet'],
    [sensitivity, 'natural', 40000, 1000, 'keep'],
  ] as const
  for (const [folder, key, first, total, setting] of batches) {
    if (key === 'natural') {
      const start = advance(createSociety({ seed: 1115, scenario: 'morning', audience: 'neighbors' }), 2)
      await upload(saveInquiry(start, defaultInquiry(start, 9, 0)))
    }
    const n = quick ? 10 : total
    const expected = (await text(join(folder, key + '.csv'))).trimEnd().split('\n')
    assert.equal(expected.length, total + 1)
    await button('已完成实验').click()
    await select('实验样本').selectOption(key)
    const archived = (await save('查证配对 CSV')).trimEnd().split('\n')
    assert.equal(archived.length, expected.length, key + ' 样本库行数')
    archived.forEach((row, i) => assert.equal(row, expected[i], key + ' 样本库第 ' + (i + 1) + ' 行'))
    const template = openRecipe(await save('复核方案 JSON'))
    assert.deepEqual(template.plan, planFor(key))
    assert.deepEqual([template.left, template.right], ['C', 'D'])
    assert.equal(template.expected, archived.join('\n') + '\n')
    await page.keyboard.press('Escape')
    await button('换种子复核').click()
    await page.getByRole('spinbutton', { name: '起始种子' }).fill(String(first))
    await select('复核组数').selectOption(String(n))
    await select('查证后规则').selectOption(setting)
    await button('运行 ' + n + ' 组').click()
    await button('查证配对 CSV').waitFor({ timeout: 600000 })
    const actual = (await save('查证配对 CSV')).trimEnd().split('\n')
    assert.equal(actual.length, n + 1)
    actual.forEach((row, i) => assert.equal(row, expected[i], key + ' 第 ' + (i + 1) + ' 行'))
    const rerun = openRecipe(await save('复核方案 JSON'))
    assert.deepEqual(rerun.plan, { ...template.plan, total: n })
    assert.equal(rerun.expected, actual.join('\n') + '\n')
    await page.keyboard.press('Escape')
    checked += n
    console.log(key, n, '组逐列一致，累计', checked, '组。')
  }
  assert.equal(workers, batches.length)
  assert.deepEqual(failures, [])
  assert.equal(page.workers().length, 0)
  console.log('离线核对通过，8 份完整样本、', checked, '组重算、4 份回放，无网络访问。')
} finally {
  await browser.close()
}
