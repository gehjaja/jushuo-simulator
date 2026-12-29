import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { restore } from '../src/core/snapshot.ts'
import { campusExperiment } from '../src/core/experiment.ts'

test('the self-contained HTML runs without a server and reproduces CLI state in the browser', async ({
  page,
  context,
}) => {
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await context.setOffline(true)
  // Exercise the exact standalone document in an offline, opaque origin. Managed
  // browsers can disable file: navigation and storage on local documents.
  await page.setContent(await readFile('dist/jushuo.html', 'utf8'))
  await expect(page.getByRole('button', { name: /查看居民 / })).toHaveCount(30)
  const size = await page.locator('.brand img').evaluate((el) => (el as HTMLImageElement).naturalWidth)
  expect(size).toBeGreaterThan(0)
  expect(
    await page.locator('.announcement').evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('data:image/svg+xml')
  await page.getByRole('slider', { name: '实验时间' }).fill('12')
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出快照' }).click()
  const file = await saved
  const snapshot = restore(await readFile(await file.path(), 'utf8'))
  expect(snapshot).toEqual(campusExperiment().baseline)
  await page.getByRole('button', { name: '分支对照' }).click()
  await expect(page.getByText('38.25%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '100 组实验' }).click()
  await page.getByLabel('实验条件').selectOption('transfer')
  await expect(page.getByRole('button', { name: /种子 80，只有 B/ })).toBeVisible({ timeout: 25000 })
  await expect(page.getByRole('region', { name: '批量对照' })).toContainText('文化馆取消合唱排练')
  expect(errors).toEqual([])
  expect(requests).toEqual([])
})
