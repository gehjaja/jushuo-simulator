import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { openInquiry, peopleTable } from '../src/society/inquiry-record.ts'
import { runInquiry } from '../src/society/inquiry.ts'
import { inquiryTable, measure, seedStart } from '../src/society/inquiry-study.ts'
import { book } from '../src/society/snapshot.ts'
const demo = '/?society=morning&inquiry=example'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const sel = (p: Page, name: string) => p.getByRole('combobox', { name, exact: true })
async function download(p: Page, label: string) {
  const waiting = p.waitForEvent('download')
  await button(p, label).click()
  return readFile(await (await waiting).path(), 'utf8')
}
test('select an individual intervention, watch its causal lag and reopen a selected branch', async ({
  page: p,
}) => {
  await p.goto('/?society=morning')
  await button(p, '一人查证').click()
  await sel(p, '查证案例').selectOption('1115')
  await expect(sel(p, '查证人')).toHaveValue('9')
  await expect(sel(p, '查证时点')).toHaveValue('2')
  const flow = p.getByRole('region', { name: '行动流向' })
  await expect(flow).toContainText('29 人改变行动')
  await expect(flow).toContainText('首次分歧')
  await button(p, '回到分支起点').click()
  await expect(flow).toContainText('0 人改变行动')
  await button(p, '同步单步').click()
  await expect(flow).toContainText('0 人改变行动')
  await expect(p.getByRole('region', { name: '个人对照' })).toContainText('尚未处理')
  await button(p, '同步单步').click()
  await expect(flow).toContainText('1 人改变行动')
  await button(p, '运行至结束').click()
  await button(p, '查看 D 的回执路径').click()
  await expect(p.locator('.sx-chain')).toContainText('查阅原始记录')
  await p.reload()
  await button(p, '返回一人查证').click()
  await expect(flow).toContainText('29 人改变行动')
  await sel(p, '对照左侧').selectOption('C')
  await expect(flow).toContainText('28 人改变行动')
  await p.reload()
  await expect(sel(p, '对照左侧')).toHaveValue('C')
  await button(p, '交换两侧').click()
  await expect(sel(p, '对照右侧')).toHaveValue('C')
  await button(p, '进入 D 世界').click()
  await expect(p.getByRole('region', { name: '社会指标' })).toBeVisible()
  await button(p, '返回一人查证').click()
  await expect(sel(p, '对照左侧')).toHaveValue('D')
})
test('the flow distinguishes offsetting responses and missing observations, importing replays at the same cursor', async ({
  page: p,
}) => {
  await p.goto(demo)
  await sel(p, '查证案例').selectOption('30746')
  const flow = p.getByRole('region', { name: '行动流向' })
  await expect(flow).toContainText('15 人改变行动')
  await expect(flow).toContainText('1 人仅一边已读')
  await expect(flow).toContainText('−11')
  await button(p, '照常到课 → 不去上课，2 人').click()
  await expect(p.getByRole('region', { name: '个人对照' })).toContainText('不去上课')
  await button(p, '同步后退').click()
  const json = await download(p, '导出查证回放')
  const { start, view } = openInquiry(json)
  expect(view.tick).toBe(11)
  expect(view.left).toBe('C')
  expect(await download(p, '逐人 CSV')).toBe(peopleTable(runInquiry(start, view.actor, view.topic), view))
  expect(await download(p, '查证报告')).toContain('第 11 步')
  await sel(p, '查证案例').selectOption('30296')
  await expect(flow).toContainText('1 人改变行动')
  await expect(p.getByRole('region', { name: '个人对照' })).toContainText('王浩')
  await button(p, '实验存档').click()
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'saved.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await expect(p.getByRole('dialog')).toBeHidden()
  await expect(p.getByRole('slider', { name: '对照时间' })).toHaveValue('11')
  expect(JSON.parse(await download(p, '导出查证回放'))).toEqual(JSON.parse(json))
})
test('the resident can restrict a receipt without receiving access to the observer experiment', async ({
  page: p,
}) => {
  await p.goto('/?society=morning&seed=1115&audience=neighbors&checking=0&t=2&resident=9')
  await expect(button(p, '一人查证')).toHaveCount(0)
  await sel(p, '交流方式').selectOption('check')
  await sel(p, '回执转述方式').selectOption('private')
  await button(p, '提交并推进一步').click()
  await expect(p.locator('.sx-letter').filter({ hasText: '教务处排课表' })).toContainText('仅本人看')
  await sel(p, '交流方式').selectOption('relay')
  await expect(sel(p, '引用的消息')).not.toContainText('教务处排课表')
  await button(p, '结束扮演').click()
  await expect(button(p, '一人查证')).toBeVisible()
})
test('local batch supports cancel, exact CSV replication and individual seed review offline', async ({
  page: p,
}) => {
  test.setTimeout(120000)
  const errors: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.context().setOffline(true)
  await p.setContent(await readFile('dist/society.html', 'utf8'))
  await button(p, '剧本库').click()
  await button(p, '一人查证示例').click()
  const { start } = openInquiry(await download(p, '导出查证回放'))
  await button(p, '换种子复核').click()
  await button(p, '运行 100 组').click()
  await button(p, '停止计算').click()
  await button(p, '运行 100 组').click()
  await expect(p.getByRole('dialog')).toContainText('84 组已读', { timeout: 90000 })
  const csv = await download(p, '查证配对 CSV')
  expect(csv).toBe(
    inquiryTable(Array.from({ length: 100 }, (_, seed) => measure(seedStart(book(start), seed), 9, 0))),
  )
  await sel(p, '复盘种子').selectOption('0')
  await button(p, '复盘这组').click()
  await expect(p.getByRole('dialog')).toBeHidden()
  await expect(sel(p, '查证人')).toHaveValue('9')
  await expect(p.locator('.sx-world-meta')).toContainText('种子 0')
  expect(errors).toEqual([])
})
test('the lab stays legible at mobile and desktop widths and has no high-priority accessibility violations', async ({
  page: p,
}) => {
  await p.goto(demo)
  await expect(sel(p, '查证时点')).toHaveValue('2')
  for (const width of [320, 360, 390, 475, 560, 660, 730, 812, 923, 1024, 1160, 1300, 1440, 1900]) {
    await p.setViewportSize({ width, height: 860 })
    await p.evaluate(() => document.fonts.ready)
    const overflow = await p.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.sx-lab button,.sx-lab select,.sx-card,.iq-flow rect')]
        .filter((el) => {
          const r = el.getBoundingClientRect()
          return r.width && (r.x < -1 || r.right > document.documentElement.clientWidth + 1)
        })
        .map((el) => el.tagName + ' ' + el.textContent?.slice(0, 20)),
    )
    expect.soft(overflow, 'width ' + width).toEqual([])
    expect
      .soft(await p.evaluate(() => document.documentElement.scrollWidth), 'page ' + width)
      .toBeLessThanOrEqual(width + 1)
  }
  const { violations } = await new AxeBuilder({ page: p })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary])])).toEqual(
    [],
  )
})

test('a local one-step replay exposes the speaker and decision threshold without editing either lane', async ({
  page: p,
}) => {
  await p.goto(demo)
  await sel(p, '查证案例').selectOption('30296')
  const json = await download(p, '导出查证回放')
  await button(p, '拆解这一步').click({ timeout: 3000 })
  const modal = p.getByRole('dialog', { name: '拆解这一步' })
  await expect(modal).toContainText('王浩')
  await expect(modal).toContainText('方远')
  await expect(modal).toContainText('0.6044')
  await expect(modal).toContainText('0.5457')
  await expect(modal).toContainText('暂停推测同伴')
  await expect(modal).toContainText('0.4314')
  await expect(modal).toContainText('照常到课')
  await button(p, 'A · 沉默一步').click()
  await expect(modal).toContainText('0.2429')
  await button(p, 'D · 带签转发').click()
  for (const width of [320, 390, 540, 840, 1280]) {
    await p.setViewportSize({ width, height: 860 })
    expect(
      await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
      'modal overflow ' + width,
    ).toBeLessThan(2)
  }
  const { violations } = await new AxeBuilder({ page: p })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.map((v) => [v.id, v.nodes[0]?.target, v.nodes[0]?.failureSummary])).toEqual([])
  await button(p, '查看方远的发言路径').click()
  await expect(p.locator('.sx-chain')).toContainText('方远')
  await button(p, '返回一人查证').click()
  expect(await download(p, '导出查证回放')).toBe(json)
  const md = await download(p, '查证报告')
  expect(md).toContain('0.4314')
  expect(md).toContain('暂停推测同伴')
  await button(p, '回到分支起点').click()
  await expect(button(p, '拆解这一步')).toBeDisabled()
})

test('an endpoint tie can be rewound to the peak without leaking later rows into a CSV export', async ({
  page: p,
}) => {
  await p.goto(demo)
  await sel(p, '查证案例').selectOption('30050', { timeout: 3000 })
  const flow = p.getByRole('region', { name: '行动流向' })
  await expect(flow).toContainText('0 人改变行动')
  await expect(flow).toContainText('累计 22 人')
  await button(p, '分歧峰值 T+07 · 17 人').click()
  await expect(flow).toContainText('17 人改变行动')
  await expect(p.getByRole('slider', { name: '对照时间' })).toHaveValue('7')
  await expect(p.getByRole('region', { name: '个人对照' })).toContainText('行动不同')
  const csv = await download(p, '逐步 CSV')
  expect(csv.trim().split('\n')).toHaveLength(7)
  await button(p, '回到分支起点').click()
  await expect(flow).not.toContainText('分歧峰值')
  await expect(flow).toContainText('累计 0 人')
})

test('saving a review or switching examples keeps its exact conditions and cursor in the local archive', async ({
  page: p,
}) => {
  await p.goto(demo)
  await sel(p, '查证案例').selectOption('30746')
  await button(p, '同步后退').click()
  await sel(p, '核对居民').selectOption('10')
  const original = await download(p, '导出查证回放')
  await button(p, '实验存档').click()
  await button(p, '另存到本机').click()
  const stored = p.getByRole('button', { name: /载入查证.*30746.*T\+11/ })
  await expect(stored).toBeVisible({ timeout: 4000 })
  await button(p, '关闭').click()
  await sel(p, '查证案例').selectOption('30296')
  await p.reload()
  await button(p, '实验存档').click()
  await stored.click()
  expect(await download(p, '导出查证回放')).toBe(original)
  await button(p, '社会现场').click()
  await button(p, '一人查证').click()
  expect(await download(p, '导出查证回放')).toBe(original)
})

test('a custom seed window still works without Worker support, filters transient cases and replays a policy change', async ({
  page: p,
}) => {
  test.setTimeout(90000)
  await p.addInitScript(() =>
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined }),
  )
  await p.goto(demo)
  await sel(p, '查证案例').selectOption('30050')
  await button(p, '换种子复核').click()
  const first = p.getByRole('spinbutton', { name: '起始种子' })
  await first.fill('4294967295', { timeout: 5000 })
  await expect(button(p, '运行 100 组')).toBeDisabled()
  await first.fill('30048')
  await sel(p, '复核组数').selectOption('10')
  await button(p, '运行 10 组').click()
  await expect(p.getByRole('dialog')).toContainText('组已读', { timeout: 45000 })
  await sel(p, '复盘范围').selectOption('transient')
  await expect(sel(p, '复盘种子')).toContainText('30050')
  const csv = await download(p, '查证配对 CSV')
  expect(csv.trim().split('\n')).toHaveLength(11)
  expect(csv.split('\n')[1]).toMatch(/^30048,/)
  await button(p, '调整复核条件').click()
  await first.fill('40000')
  await sel(p, '查证后规则').selectOption('resume')
  await button(p, '运行 10 组').click()
  await expect(p.getByRole('dialog')).toContainText('组已读', { timeout: 45000 })
  await sel(p, '复盘种子').selectOption('40000')
  await button(p, '复盘这组').click()
  const { start } = openInquiry(await download(p, '导出查证回放'))
  expect(start.config.seed).toBe(40000)
  expect(start.rules.checking).toBe(0.055)
  expect(start.config.rules.checking).toBe(0)
  expect(start.commands.at(-1)?.tick).toBe(2)
})

test('the bundled study catalog works offline and opens the inspected environment instead of the live one', async ({
  page: p,
}) => {
  test.setTimeout(60000)
  const errors: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.context().setOffline(true)
  await p.setContent(await readFile('dist/society.html', 'utf8'))
  await button(p, '一人查证').click()
  await button(p, '已完成实验').click({ timeout: 4000 })
  const d = p.getByRole('dialog')
  await expect(d).toContainText('822 组已读')
  await expect(d).toContainText('−15.05')
  await sel(p, '复盘范围').selectOption('offset')
  await expect(sel(p, '复盘种子').locator('option')).toHaveCount(3)
  expect(await download(p, '查证配对 CSV')).toBe(
    await readFile('benchmarks/inquiry/confirmation.csv', 'utf8'),
  )
  await sel(p, '实验样本').selectOption('resume')
  await expect(d).toContainText('828 组已读')
  await expect(d).toContainText('−0.20')
  await sel(p, '复盘种子').selectOption('40000')
  for (const width of [320, 375, 512, 760, 1120]) {
    await p.setViewportSize({ width, height: 780 })
    expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth), 'overflow ' + width).toBeLessThan(2)
  }
  await button(p, '复盘这组').click()
  const { start, view } = openInquiry(await download(p, '导出查证回放'))
  expect(view.left).toBe('C')
  expect(view.right).toBe('D')
  expect(start.config.seed).toBe(40000)
  expect(start.config.rules.checking).toBe(0)
  expect(start.rules.checking).toBe(0.055)
  expect(errors).toEqual([])
})

test('blocked browser storage suggests exporting the actual comparison and never calls it a broken archive', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Browser policy', 'SecurityError')
      },
    })
  })
  await p.goto(demo)
  const status = p.getByRole('alert')
  await expect(status).toContainText('浏览器未开放本机存储')
  await expect(status).toContainText('导出查证回放')
  await expect(status).not.toContainText('无法恢复')
  await button(p, '实验存档').click()
  await expect(p.getByRole('dialog')).toContainText('导出查证回放')
  await expect(button(p, '另存到本机')).toBeDisabled()
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    p.getByRole('dialog').getByRole('button', { name: '导出查证回放' }).click(),
  ])
  const replay = openInquiry(await readFile(await file.path(), 'utf8'))
  expect(replay.start.config.seed).toBe(1115)
  expect(replay.view.tick).toBe(12)
})

test('save and recheck a different experiment without replacing the current world or trusting imported numbers', async ({
  page: p,
}) => {
  test.setTimeout(90000)
  await p.goto(demo)
  await button(p, '换种子复核').click()
  await p.getByRole('spinbutton', { name: '起始种子' }).fill('40000')
  await sel(p, '复核组数').selectOption('10')
  await sel(p, '查证后规则').selectOption('resume')
  await button(p, '运行 10 组').click()
  const d = p.getByRole('dialog')
  await expect(d).toContainText('组已读', { timeout: 30000 })
  await sel(p, '批量对照左侧').selectOption('C')
  const a = await download(p, '复核方案 JSON')
  const csv = await download(p, '查证配对 CSV')
  await p.keyboard.press('Escape')
  await sel(p, '查证案例').selectOption('30296')
  const before = await download(p, '导出查证回放')
  await button(p, '换种子复核').click()
  const pick = (content: string) =>
    d
      .getByLabel('导入复核方案')
      .setInputFiles({ name: 'batch.json', mimeType: 'application/json', buffer: Buffer.from(content) })
  await pick('{"format":"fake"}')
  await expect(d).toContainText('复核方案格式')
  await pick(a)
  await expect(d).toContainText('40000–40009')
  await expect(d).toContainText('5.5%')
  await expect(d.getByRole('progressbar')).toHaveCount(0)
  await button(p, '重算 10 组').click()
  await expect(d).toContainText('10 组逐列一致', { timeout: 30000 })
  await expect(sel(p, '批量对照左侧')).toHaveValue('C')
  expect(await download(p, '查证配对 CSV')).toBe(csv)
  expect(await download(p, '复核方案 JSON')).toBe(a)
  await button(p, '返回当前实验').click()
  const bad = JSON.parse(a)
  const lines: string[] = bad.expected.split('\n')
  const index = lines[0].split(',').indexOf('D_held')
  const cells = lines[1].split(',')
  cells[index] = String(+cells[index] ? +cells[index] - 1 : 1)
  lines[1] = cells.join(',')
  bad.expected = lines.join('\n')
  await pick(JSON.stringify(bad))
  await button(p, '重算 10 组').click()
  await expect(d).toContainText(/40000.*D_held/, { timeout: 30000 })
  await expect(d).not.toContainText('逐列一致')
  expect(await download(p, '查证配对 CSV')).toBe(csv)
  await p.keyboard.press('Escape')
  expect(await download(p, '导出查证回放')).toBe(before)
})

test('the archive recognizes a custom batch and inspection switches only after explicit recomputation and selection', async ({
  page: p,
}) => {
  test.setTimeout(65000)
  await p.goto('/?society=morning&t=1&seed=42')
  const open = async () => {
    await button(p, '实验存档').click()
    await p.locator('input[type=file]').setInputFiles('experiments/inquiry-ferry.json')
    await expect(p.getByRole('dialog')).toContainText('渡轮今晚提前收班')
  }
  await open()
  await expect(p.getByRole('dialog')).not.toContainText('组已读')
  await button(p, '返回当前实验').click()
  await expect(p.locator('.sx-world-meta')).toContainText('种子 42')
  await open()
  await button(p, '重算 10 组').click()
  await expect(p.getByRole('dialog')).toContainText('10 组逐列一致', { timeout: 30000 })
  await button(p, '复盘这组').click()
  const { start, view } = openInquiry(await download(p, '导出查证回放'))
  expect(start.config.scenario).toBe('custom')
  expect(start.config.population).toBe(24)
  expect(start.config.seed).toBe(200000)
  expect(start.rules.checking).toBe(0.055)
  expect(start.rules.pressure).toBe(0.73)
  expect([view.left, view.right, view.actor, view.tick]).toEqual(['D', 'B', 3, 14])
})
