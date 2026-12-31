import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

const go = (page: Page, name: string) =>
  page
    .getByRole('button', {
      name: ['切换剧本', '切换身份', '自定义实验', '神明', '居民'].includes(name)
        ? new RegExp('^' + name)
        : name,
      exact: true,
    })
    .click()
async function audit(page: Page, label: string) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    )
  })
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect
    .soft(
      violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary])]),
      label,
    )
    .toEqual([])
}
async function fits(p: Page, label: string) {
  await p.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
  const result = await p.evaluate(() => {
    const width = document.documentElement.clientWidth
    const over = [
      ...document.querySelectorAll<HTMLElement>(
        '.sx-lab button,.sx-lab select,.sx-lab .sx-card,.sx-lab h1,.sx-lab .sx-name',
      ),
    ].filter((e) => {
      const box = e.getBoundingClientRect()
      return box.width && (box.left < -1 || box.right > width + 1)
    })
    const plot = Array.from(document.querySelectorAll<HTMLElement>('.sx-plot small,.sx-xaxis span')).filter(
      (n) => n.textContent && n.getBoundingClientRect().height > 22,
    )
    const people = Array.from(document.querySelectorAll<HTMLElement>('.sx-node'))
    const areas = people.map((n) => n.getBoundingClientRect())
    const overlap = areas.some((a, i) =>
      areas.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < a.width),
    )
    return {
      beyond: document.documentElement.scrollWidth > width + 1,
      over: over.slice(0, 4).map((n) => n.className),
      overlap,
      labels: plot.map((n) => n.textContent).slice(0, 3),
    }
  })
  expect.soft(result, label).toEqual({ beyond: false, over: [], overlap: false, labels: [] })
}

test('mobile and desktop layouts keep every person, timeline and axis within view', async ({ page: p }) => {
  test.setTimeout(75000)
  await p.goto('/?society=morning')
  await expect(p.locator('.sx-node')).toHaveCount(30)
  for (const width of [320, 360, 390, 560, 661, 768, 915, 980, 1024, 1200, 1366, 1900]) {
    await p.setViewportSize({ width, height: 800 })
    await fits(p, 'map ' + width)
  }
  for (const name of ['消息溯源', '关系演化', '平行世界']) {
    await go(p, name)
    for (const width of [320, 360, 390, 660, 768, 980, 1100, 1440]) {
      await p.setViewportSize({ width, height: 850 })
      await fits(p, name + ' ' + width)
    }
  }
  await p.setViewportSize({ width: 320, height: 690 })
  await go(p, '切换剧本')
  await go(p, '自定义实验')
  await fits(p, 'custom')
  await p.keyboard.press('Escape')
  await go(p, '社会现场')
  await go(p, '扮演')
  await go(p, '进入居民模式')
  await fits(p, 'resident')
})
test('dense world, fullscreen and mobile map controls', async ({ page: p }) => {
  await p.goto('/?society=morning')
  await go(p, '切换剧本')
  await p.getByLabel('人口数量').fill('60')
  await go(p, '创建实验')
  await expect(p.locator('.sx-node')).toHaveCount(60)
  await go(p, '单步推进')
  await go(p, '传播')
  await go(p, '全屏关系图')
  await expect(p.locator('.sx-big')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('.sx-big')).toHaveCount(0)
  for (const width of [320, 390, 800, 1024, 1280, 1600]) {
    await p.setViewportSize({ width, height: 810 })
    await fits(p, 'sixty people ' + width)
  }
  await p.setViewportSize({ width: 390, height: 800 })
  await go(p, '信任')
  await go(p, '选择居民 居民60')
  await expect(p.getByRole('region', { name: '居民认知' })).toContainText('居民60')
})
test('on a phone the delivery list, pinned map and duplicate receipts have accessible labels and contrast', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 765 })
  await p.goto('/?society=morning&t=5')
  await go(p, '传播')
  await audit(p, 'mobile deliveries and counters')
  await go(p, '查看刘扬发给王浩的消息')
  await audit(p, 'unread copy')
  await go(p, '前进一轮看反应')
  await go(p, '在关系图上看')
  await audit(p, 'pinned handoffs')
  await p.goto('/?story=trace&student=11')
  await go(p, '查看方远的同源消息')
  await audit(p, 'different outcomes of one broadcast')
  await go(p, '在座位图上看')
  await audit(p, 'selected classroom path')
})
test('society views and player forms meet WCAG color and naming checks', async ({ page: p }) => {
  test.setTimeout(120000)
  await p.goto('/?society=morning')
  await audit(p, 'society')
  await go(p, '王浩的档案')
  await audit(p, 'resident trajectory')
  await p.keyboard.press('Escape')
  for (const label of ['切换剧本', '实验存档', '实验说明', '切换身份']) {
    await go(p, label)
    await audit(p, label)
    await p.keyboard.press('Escape')
  }
  for (const label of ['消息溯源', '关系演化', '平行世界']) {
    await go(p, label)
    await audit(p, label)
  }
  await go(p, '社会现场')
  await go(p, '切换身份')
  await go(p, '神明')
  await go(p, '进入神明模式')
  await go(p, '干预世界')
  await audit(p, 'god')
  await p.keyboard.press('Escape')
  await go(p, '扮演')
  await go(p, '进入居民模式')
  await audit(p, 'resident')
})
test('standalone society artifact cold starts with all network access blocked', async ({ page: p }) => {
  test.setTimeout(70000)
  const html = await readFile('dist/society.html', 'utf8')
  const requests: string[] = []
  p.on('request', (r) => {
    if (r.url().startsWith('http')) requests.push(r.url())
  })
  await p.context().setOffline(true)
  await p.setContent(html)
  await expect(p.locator('.sx-node')).toHaveCount(30)
  await go(p, '回到起点')
  await go(p, '单步推进')
  await expect(p.getByRole('region', { name: '社会指标' })).toContainText('30 / 30')
  await go(p, '平行世界')
  await go(p, '批量复核')
  await go(p, '运行 100 组')
  await expect(p.getByRole('dialog')).toContainText('100 组已完成', { timeout: 50000 })
  await expect(p.getByRole('dialog')).toContainText('40.45%')
  expect(requests).toEqual([])
})
test('a direct resident visit leaves the propagation workspace untouched and downloads its code only on exit', async ({
  page: p,
}) => {
  await p.goto('/?society=morning&resident=4')
  await expect(p.getByRole('heading', { name: '我是苏晴' })).toBeVisible()
  const legacyStored = () => p.evaluate(() => !!localStorage.getItem('jushuo:workspace:v3'))
  expect(await legacyStored()).toBe(false)
  const scripts = () =>
    p.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((r) => r.name)
        .filter((n) => /\/assets\/.+\.js$/.test(n)),
    )
  const before = await scripts()
  await go(p, '结束扮演')
  await go(p, '传播实验')
  await expect(p.getByRole('button', { name: '模拟实验' })).toBeVisible()
  expect(await legacyStored()).toBe(true)
  expect((await scripts()).length).toBeGreaterThan(before.length)
  await go(p, '社会实验室')
  await expect(p.getByRole('region', { name: '居民认知' })).toBeVisible()
})
