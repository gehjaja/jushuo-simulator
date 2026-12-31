// Exercise the production bundle at a project path, or the actual public Pages site.
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const path = '/jushuo-simulator/'
const live = process.argv.includes('--live')
const server = live
  ? null
  : await preview({
      base: path,
      build: { outDir: 'dist/pages' },
      preview: { host: '127.0.0.1', port: 0, strictPort: false },
    })
const address = server?.httpServer.address()
const site = live
  ? 'https://gehjaja.github.io' + path
  : 'http://127.0.0.1:' + (address && typeof address === 'object' ? address.port : 0) + path
const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
try {
  const browser = await chromium.launch({ executablePath })
  try {
    for (const width of [1360, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 870 }, locale: 'zh-CN' })
      page.setDefaultTimeout(live ? 45000 : 7000)
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
      })
      page.on('request', (r) => {
        if (/^https?:/.test(r.url()) && !r.url().startsWith(site)) errors.push('outside project: ' + r.url())
      })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const navigate = async (query = '') => {
        const response = await page.goto(site + query)
        assert.equal(response?.status(), 200, site + query)
        assert.equal(new URL(page.url()).pathname, path)
      }
      await navigate()
      await expect(page.locator('.sx-brand')).toContainText('V2.1', { timeout: live ? 45000 : 5000 })
      await expect
        .poll(() => page.locator('.sx-brand img').evaluate((im: HTMLImageElement) => im.naturalWidth))
        .toBeGreaterThan(0)
      const classroom = page.getByRole('region', { name: '全班的上课计划' })
      await expect(classroom.getByRole('button')).toHaveCount(30)
      await expect(button('查一下课表')).toBeInViewport({ ratio: 1 })
      const impact = page.getByRole('dialog', { name: '谁影响了谁' })
      await expect(button('谁影响了谁')).toBeInViewport()
      await expect(classroom.locator('path[marker-end]')).toHaveCount(2)
      await button('谁影响了谁').click()
      await expect(impact).toContainText('张辰发给赵一诺')
      await expect(impact).toContainText('提高了 4.2 个百分点')
      await expect(impact).not.toContainText('教务处排课表')
      await page.keyboard.press('Escape')
      await button('查一下课表').click()
      await button('附上课表原件').click()
      await button('暂停播放').click()
      await page.getByLabel('查看第几轮').fill('4')
      await expect(classroom.locator('path[marker-end]')).toHaveCount(3)
      await button('直接看结局').click()
      await expect(classroom).toContainText('去上课29')
      await button('谁影响了谁').click()
      await expect(impact).toContainText('江悦发给王浩')
      await expect(impact).toContainText('少了这条，王浩会选择不去上课')
      await button('查看赵一诺发给江悦').click()
      await button('改看苏晴 会改选').click()
      await button('跟到夏桐 第 5 轮').click()
      await expect(impact).toContainText('方远也转来了同一份原件')
      await button('在座位图上看').click()
      await expect(classroom.locator('[data-relay=recipient]')).toHaveText('夏桐')
      await button('先不回应，30 人不去').click()
      await expect(classroom).toContainText('不去30')
      await button('查看赵一诺的想法').click()
      await expect(page.getByRole('dialog')).toContainText('同一个源头')
      await page.keyboard.press('Escape')
      await navigate('?story=trace')
      await expect(impact).toContainText('江悦发给王浩')
      await expect(impact).toContainText('45.7%')
      await navigate('?story=trace&student=11')
      await expect(impact).toContainText('方远也转来了同一份原件')
      await page.keyboard.press('Escape')
      assert.equal(await page.evaluate(() => localStorage.getItem('jushuo:human-lab:2')), null)
      await button('进入实验室').click()
      await expect(page.locator('.sx-node')).toHaveCount(30)
      await page.reload()
      await expect(page.locator('.sx-node')).toHaveCount(30)
      await button('传播').click()
      await button('谁影响了谁').click()
      await expect(impact).toContainText('还没读')
      await button('前进一轮看反应').click()
      await expect(impact).toContainText('少了这条，王浩会选择不去上课')
      await button('在关系图上看').click()
      await expect(page.getByRole('group', { name: '关系图上的传播路径' })).toContainText('刘扬')
      await button('退出追踪').click()
      await button('传播实验').click()
      await expect(button('模拟实验')).toBeVisible()
      await page.reload()
      await expect(button('模拟实验')).toBeVisible()
      await button('社会实验室').click()
      await expect(button('一人查证')).toBeVisible()
      await navigate('?society=morning&inquiry=example')
      await expect(page.getByRole('region', { name: '行动流向' })).toContainText('29 人改变行动')
      await button('已完成实验').click()
      await expect(page.getByRole('dialog')).toContainText('822 组已读', { timeout: live ? 60000 : 12000 })
      await page.getByLabel('实验样本').selectOption('resume')
      await expect(page.getByRole('dialog')).toContainText('828 组已读')
      await page.keyboard.press('Escape')
      await button('换种子复核').click()
      await page.getByLabel('复核组数').selectOption('10')
      await button('运行 10 组').click()
      await expect(page.getByRole('dialog')).toContainText('组已读', { timeout: 30000 })
      await page.keyboard.press('Escape')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      await navigate('?society=morning&resident=4')
      await expect(page.getByRole('heading', { name: '我是苏晴' })).toBeVisible()
      await expect(button('谁影响了谁')).toHaveCount(0)
      await navigate('?propagation')
      await expect(button('模拟实验')).toBeVisible()
      assert.deepEqual(errors, [])
      console.log(
        site,
        width +
          'px 教室结局、逐段追踪、单条影响、同源消息、关系图、实验切换与刷新、样本库、10 组重算、居民入口均通过。',
      )
      await page.close()
    }
  } finally {
    await browser.close()
  }
} finally {
  await server?.close()
}
