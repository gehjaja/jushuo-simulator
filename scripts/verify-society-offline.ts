// Run the packaged HTML with no network access and compare every metric
// emitted by its inline worker against the independently generated CLI files.
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { report, resumeComparison } from '../src/society/parallel.ts'
import type { Study } from '../src/society/study-report.ts'

const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'zh-CN' })
  const errors: string[] = []
  let launches = 0,
    rows = 0
  page.on('worker', (worker) => {
    launches++
    if (!/^(blob:|data:)/.test(worker.url())) errors.push(worker.url())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function save(name: string) {
    const file = page.waitForEvent('download')
    await button(name).click()
    return readFile(await (await file).path(), 'utf8')
  }
  async function upload(json: string) {
    await button('实验存档').click()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'comparison.json', mimeType: 'application/json', buffer: Buffer.from(json) })
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    const after = resumeComparison(await save('导出对照回放'))
    assert.deepEqual(report(after), report(resumeComparison(json)))
  }
  await page.context().setOffline(true)
  await page.setContent(await readFile('dist/society.html', 'utf8'))
  for (const dir of ['results/society', 'results/society-local']) {
    const read = (...path: string[]) => readFile(join(dir, ...path), 'utf8')
    const study: Study = JSON.parse(await read('summary.json'))
    assert.equal(study.samples.length, dir.endsWith('-local') ? 3 : 17)
    const [header, ...lines] = (await read('pairs.csv')).trimEnd().split('\n')
    for (const sample of study.samples) {
      const { scenario } = sample.design
      const name = scenario + '-' + sample.plan
      await upload(await read(name, 'comparison.json'))
      assert.equal(await save('导出差异报告'), await read(name, 'comparison.md'))
      assert.equal(await save('导出指标 CSV'), await read(name, 'metrics.csv'))
      await button('批量复核').click()
      await button('运行 100 组').click()
      await page.getByText('100 组已完成', { exact: true }).waitFor({ timeout: 180000 })
      assert.deepEqual(JSON.parse(await save('导出统计 JSON')), { ...sample, seeds: study.seeds })
      const expected = lines.filter((line) => {
        const fields = line.split(',')
        return fields[0] === scenario && fields[2] === sample.plan
      })
      assert.equal(expected.length, 400)
      const actual = (await save('导出配对 CSV')).trimEnd().split('\n')
      assert.equal(actual.length, expected.length + 1)
      assert.equal(actual[0], header)
      expected.forEach((row, i) => assert.equal(actual[i + 1], row, name + ' · 第 ' + (i + 1) + ' 行有差异'))
      await page.keyboard.press('Escape')
      rows += expected.length
      console.log(dir, name, expected.length, '条分支记录一致')
    }
  }
  for (const name of ['example', 'pilot']) {
    await upload(await readFile('results/society-confirm/' + name + '.json', 'utf8'))
    assert.equal(
      await save('导出差异报告'),
      await readFile('results/society-confirm/' + name + '.md', 'utf8'),
    )
  }
  assert.deepEqual(errors, [])
  assert.equal(rows, 8000)
  assert.equal(launches, 20)
  assert.equal(page.workers().length, 0)
  console.log('离线 20 组条件共 8000 条分支与 CLI 逐列相同，22 份对照回放一致，无网络访问。')
} finally {
  await browser.close()
}
