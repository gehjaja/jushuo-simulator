import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { restore } from '../src/core/snapshot.ts'

const button = (page: Page, name: string) => {
  const variable = ['切换世界', '切换分支', '适应画布', '指标详情', '查看或切换事件', '查看 B 的首个差异']
  return variable.includes(name)
    ? page.getByRole('button', { name: new RegExp('^' + name) })
    : page.getByRole('button', { name, exact: true })
}
const modal = (page: Page) => page.getByRole('dialog')
const clock = (page: Page) => page.getByRole('slider', { name: '实验时间' })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('30 real residents, graph interactions, belief inspection and timeline playback', async ({ page }) => {
  await expect(page.getByRole('button', { name: /查看居民 / })).toHaveCount(30)
  await expect(page.getByText('今晚八点天文社试拍星空，只关闭操场看台灯十分钟').first()).toBeVisible()
  await button(page, '查看居民 林知夏').click()
  await expect(modal(page)).toContainText('天文社社长')
  await expect(modal(page)).toContainText('当前信念')
  await page.keyboard.press('Escape')
  await button(page, '关系网络').click()
  await expect(page.getByText('敌对', { exact: true })).toBeVisible()
  await button(page, '放大').click()
  await expect(page.getByText('120%')).toBeVisible()
  await button(page, '适应画布').click()
  await button(page, '传播路径').click()
  await button(page, '回到起点').click()
  await expect(clock(page)).toHaveValue('0')
  await button(page, '单步推进').click()
  await expect(clock(page)).toHaveValue('1')
  await page.getByLabel('播放倍速').selectOption('4')
  await button(page, '开始运行').click()
  await expect(clock(page)).not.toHaveValue('1')
  await button(page, '暂停').click()
  const tick = await clock(page).inputValue()
  await page.reload()
  await expect(clock(page)).toHaveValue(tick)
})

test('the unprimed comparison does not promise a particular conclusion', async ({ page }) => {
  await button(page, '分支对照').click()
  await expect(page.getByText('20.84%').first()).toBeVisible()
  await expect(page.getByText('38.25%').first()).toBeVisible()
  await expect(page.getByText('未出现“学校取消夜跑”')).toHaveCount(2)
  await expect(button(page, '追溯结论')).toHaveCount(0)
  await button(page, '查看 B 的首个差异').click()
  await expect(modal(page)).toContainText('许言')
  await expect(modal(page)).toContainText('时间偏移')
})

test('rewind, create a branch at tick zero, edit one rule, change branch again', async ({ page }) => {
  await button(page, '创建分支').click()
  await modal(page).getByLabel('分支名称').fill('不传播')
  await modal(page).getByLabel('克隆时刻').fill('0')
  await modal(page).getByLabel('转发意愿').fill('0')
  await modal(page).getByRole('button', { name: '创建分支' }).click()
  await expect(clock(page)).toHaveValue('0')
  await button(page, '单步推进').click()
  await expect(page.getByText('3.3%')).toBeVisible()
  await button(page, '切换分支').click()
  await page.getByRole('button', { name: /基准分支/ }).click()
  await expect(clock(page)).toHaveValue('5')
  await button(page, '传播规则').click()
  await modal(page).getByLabel('篡改倾向').fill('41')
  await button(page, '应用规则').click()
  await button(page, '传播规则').click()
  await expect(modal(page).getByLabel('篡改倾向')).toHaveValue('41')
})

test('custom world supports natural and structured interventions plus snapshot round trip', async ({
  page,
}) => {
  await button(page, '切换世界').click()
  await button(page, '新建世界').click()
  await modal(page).getByLabel('世界名称').fill('测试校园')
  await modal(page).getByLabel('居民人数').fill('16')
  await modal(page).getByLabel('随机种子').fill('17')
  await button(page, '创建世界').click()
  await expect(page.getByRole('button', { name: /查看居民 / })).toHaveCount(16)
  await button(page, '投放事件').click()
  await modal(page).getByLabel('事件原文').fill('明早图书馆整理书架，借阅暂停')
  await button(page, '确认投放').click()
  await button(page, '单步推进').click()
  await button(page, '投放事件').click()
  await button(page, '结构化').click()
  for (const [name, value] of Object.entries({
    事件: '招新',
    时间: '周一',
    地点: '报告厅',
    影响: '学生可报名',
  })) {
    await modal(page).getByLabel(name, { exact: true }).fill(value)
  }
  await button(page, '确认投放').click()
  const downloading = page.waitForEvent('download')
  await button(page, '导出快照').click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('snapshot.json')
  const path = await download.path()
  const w = restore(await readFile(path, 'utf8'))
  expect(w.config.seed).toBe(17)
  expect(w.topics.map((t) => t.event)).toEqual(['图书馆整理书架', '招新'])
  await button(page, '世界存档').click()
  await page.locator('input[type="file"]').setInputFiles(path)
  await expect(clock(page)).toHaveValue('1')
  await expect(page.getByText(/学生可报名/).first()).toBeVisible()
})

test('mobile layout remains usable for detailed metrics and graph selections', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(button(page, '查看居民 林知夏')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await button(page, '指标详情').click()
  await expect(modal(page)).toContainText('槽位偏离度')
  await expect(modal(page)).toContainText('版本分布')
  await page.keyboard.press('Escape')
  await button(page, '查看居民 林知夏').click()
  await expect(modal(page)).toContainText('当前信念')
})

test('the comparison chart groups identical ticks and exposes the first decision that differs', async ({
  page,
}) => {
  await button(page, '分支对照').click()
  await expect(page.getByText('首个决策差异')).toBeVisible()
  const slider = page.getByRole('slider', { name: '对照时刻' })
  await slider.fill('2')
  await expect(page.getByText('A 4.58%', { exact: true })).toBeVisible()
  await expect(page.getByText('B 12.29%', { exact: true })).toBeVisible()
  await page.getByLabel('对照指标').selectOption('reach')
  await expect(page.getByText('B 36.67%', { exact: true })).toBeVisible()
  await button(page, '查看 B 的首个差异').click()
  await expect(modal(page)).toContainText('许言')
  await expect(modal(page)).toContainText('时间偏移')
})

test('from an empty campus, repeat acceptance by rewinding and changing only mutation', async ({ page }) => {
  await button(page, '切换世界').click()
  await button(page, '新建世界').click()
  await modal(page).getByLabel('世界名称').fill('校内对照')
  await button(page, '创建世界').click()
  await expect(clock(page)).toHaveValue('0')
  await button(page, '投放事件').click()
  await button(page, '填入天文社示例').click()
  await button(page, '确认投放').click()
  await page.getByLabel('播放倍速').selectOption('8')
  await button(page, '开始运行').click()
  await expect(clock(page)).toHaveValue('12', { timeout: 9000 })
  await button(page, '创建分支').click()
  await modal(page).getByLabel('克隆时刻').fill('0')
  await modal(page).getByLabel('分支名称').fill('提高篡改倾向')
  await modal(page).getByLabel('篡改倾向').fill('80')
  await modal(page).getByRole('button', { name: '创建分支' }).click()
  await button(page, '开始运行').click()
  await expect(clock(page)).toHaveValue('12', { timeout: 9000 })
  await button(page, '分支对照').click()
  await expect(page.getByText('20.84%', { exact: true })).toBeVisible()
  await expect(page.getByText('38.25%', { exact: true })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await button(page, '导出对照').click()
  const report = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  expect(report.sameOrigin).toBe(true)
  expect(report.rulesChanged).toEqual(['mutation'])
  expect(report.firstDivergence.actor).toBe(7)
  expect(report.branches.map((b: { config: { name: string } }) => b.config.name)).toEqual([
    '校内对照',
    '校内对照',
  ])
})

test('a malformed import leaves the active experiment intact', async ({ page }) => {
  await button(page, '世界存档').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('alert')).toContainText('快照')
  await button(page, '模拟实验').click()
  await expect(clock(page)).toHaveValue('5')
  await expect(page.getByText('76.7%')).toBeVisible()
})

test('a corrected slot survives switching input modes, with the original words unchanged', async ({
  page,
}) => {
  await button(page, '投放事件').click()
  const raw = '明天早上八点，图书馆整理书架，借阅暂停'
  await modal(page).getByLabel('事件原文').fill(raw)
  await button(page, '结构化').click()
  await modal(page).getByLabel('地点', { exact: true }).fill('图书馆一楼')
  await button(page, '自然语言').click()
  await expect(modal(page).getByLabel('事件原文')).toHaveValue(raw)
  await button(page, '结构化').click()
  await expect(modal(page).getByLabel('地点', { exact: true })).toHaveValue('图书馆一楼')
  await button(page, '确认投放').click()
  await button(page, '查看或切换事件').click()
  await expect(modal(page)).toContainText('图书馆一楼')
  await expect(modal(page)).toContainText(raw)
  await modal(page)
    .getByRole('button', { name: /今晚八点天文社/ })
    .click()
  await expect(button(page, '查看或切换事件')).toContainText('今晚八点天文社')
})

test('graph search, activity filtering and multi-recipient inspection are operable', async ({ page }) => {
  await button(page, '全屏查看').click()
  await button(page, '查找居民').click()
  await page.getByRole('textbox', { name: '搜索姓名或身份' }).fill('白露')
  await page.keyboard.press('Enter')
  await expect(modal(page)).toContainText('白露')
  await button(page, '性格属性').click()
  await expect(modal(page)).toContainText('弱权重属性')
  await button(page, '社交关系').click()
  await expect(modal(page)).toContainText('信任')
  await page.keyboard.press('Escape')
  await button(page, '退出全屏').click()
  await page.getByLabel('筛选动态').selectOption('edit')
  await page
    .getByRole('button', { name: /白露.*篡改/ })
    .first()
    .click()
  await button(page, '发给杨帆').click()
  await expect(modal(page)).toContainText('杨帆')
  await modal(page).getByText('规则判定依据').click()
  await expect(modal(page).getByRole('table')).toContainText('抽样值')
})

test('large community maps remain searchable on small screens without overlapping visible names', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await button(page, '世界存档').click()
  await button(page, '新建世界').click()
  await modal(page)
    .getByRole('button', { name: /社区模板/ })
    .click()
  await modal(page).getByLabel('居民人数').fill('120')
  await modal(page).getByLabel('初始关系密度').fill('8')
  await button(page, '创建世界').click()
  const residents = page.getByRole('button', { name: /查看居民 / })
  await expect(residents).toHaveCount(120)
  await expect(button(page, '切换世界')).toContainText('邻里社区')
  const overlaps = await residents.evaluateAll((items) => {
    const shapes = items.map((el) => el.getBoundingClientRect())
    return items.filter((el, i) => {
      const label = el.querySelector('.person-name')?.getBoundingClientRect()
      if (!label?.width || !label.height) return false
      return shapes.some(
        (s, j) =>
          j !== i &&
          Math.min(label.right, s.right) - Math.max(label.left, s.left) > 1 &&
          Math.min(label.bottom, s.bottom) - Math.max(label.top, s.top) > 1,
      )
    }).length
  })
  expect(overlaps).toBe(0)
  await button(page, '查找居民').click()
  await page.getByRole('textbox', { name: '搜索姓名或身份' }).fill('居民120')
  await page.keyboard.press('Enter')
  await expect(modal(page)).toContainText('居民120')
})

test('viewing a comparison result carries the selected event into the lab', async ({ page }) => {
  await button(page, '投放事件').click()
  await modal(page).getByLabel('事件原文').fill('明天下午图书馆闭馆，借阅暂停')
  await button(page, '确认投放').click()
  await button(page, '分支对照').click()
  await page.getByLabel('观察事件 1').selectOption('0')
  await button(page, '查看终局').first().click()
  await expect(clock(page)).toHaveValue('12')
  await expect(button(page, '查看或切换事件')).toContainText('今晚八点天文社')
})

test('a finished empty world offers a way back before the first intervention', async ({ page }) => {
  await button(page, '切换世界').click()
  await button(page, '新建世界').click()
  await button(page, '创建世界').click()
  await clock(page).fill('12')
  await expect(button(page, '投放事件')).toBeDisabled()
  const announcement = page.getByRole('button', { name: /尚未投放事件/ })
  await expect(announcement).toContainText('回到起点')
  await announcement.click()
  await expect(clock(page)).toHaveValue('0')
  await button(page, '填入天文社示例').click()
  await button(page, '确认投放').click()
  await expect(button(page, '查看或切换事件')).toContainText('今晚八点天文社')
})

test('the live feed flags a multi-recipient transmission and opens every destination', async ({ page }) => {
  await clock(page).fill('1')
  const row = page.getByRole('button', { name: /林知夏.*转发/ }).first()
  await expect(row).toContainText('等4人')
  await row.click()
  await expect(modal(page).getByRole('button', { name: /发给/ })).toHaveCount(4)
})

test('a custom comparison phrase can be traced, exported and reset to the campus conclusion', async ({
  page,
}) => {
  await button(page, '分支对照').click()
  await expect(page.getByText('未出现“学校取消夜跑”')).toHaveCount(2)
  await button(page, '追踪说法').click()
  await page.getByLabel('追踪词句').fill('全面停用')
  await button(page, '应用追踪').click()
  await expect(page.getByText(/4 人收到.*2 人保留/)).toBeVisible()
  await expect(page.getByText(/9 人收到.*7 人保留/)).toBeVisible()
  await button(page, '追溯结论').last().click()
  await expect(modal(page)).toContainText('范围扩大')
  await page.keyboard.press('Escape')
  const downloading = page.waitForEvent('download')
  await button(page, '导出对照').click()
  const data = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  expect(data.observation.phrase).toBe('全面停用')
  expect(data.branches[1].match.retained).toBe(7)
  expect(data.branches[1].trace.at(-1).from).toBe('沈星河')
  await button(page, '恢复默认追踪').click()
  await expect(page.getByText('未出现“学校取消夜跑”')).toHaveCount(2)
})
