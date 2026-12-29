import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { restore } from '../src/core/snapshot.ts'
import { rowFor, summarize } from '../src/core/batch.ts'
import { campusExperiment } from '../src/core/experiment.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const modal = (p: Page) => p.getByRole('dialog')
const download = async (p: Page, name: string) => {
  const saved = p.waitForEvent('download')
  await button(p, name).click()
  return readFile(await (await saved).path(), 'utf8')
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('evolution weights and a custom literal transformation can be applied, saved and cloned', async ({
  page,
}) => {
  await button(page, '回到起点').click()
  await button(page, '传播规则').click()
  await modal(page).getByText('谣言演化规则', { exact: true }).click()
  await button(page, '禁用内置规则').click()
  await button(page, '添加替换规则').click()
  await modal(page).getByLabel('篡改倾向', { exact: true }).fill('100')
  await modal(page).getByLabel('规则名称 1').fill('延长时限')
  await modal(page).getByLabel('匹配文字 1').fill('十分钟')
  await modal(page).getByLabel('替换文字 1').fill('一小时')
  await button(page, '应用规则').click()
  await page.getByRole('slider', { name: '实验时间' }).fill('12')
  await page.reload()
  const w = restore(await download(page, '导出快照'))
  expect(w.rules.evolution.weights.time).toBe(0)
  expect(w.messages.some((m) => m.mutation === '自定义改写' && m.impact.includes('一小时'))).toBe(true)
  await page.getByLabel('筛选动态').selectOption('edit')
  await page
    .getByRole('button', { name: /自定义改写/ })
    .first()
    .click()
  await modal(page).getByText('规则判定依据').click()
  await expect(modal(page)).toContainText('延长时限')
  await page.keyboard.press('Escape')
  await button(page, '创建分支').click()
  await modal(page).getByLabel('克隆时刻').fill('0')
  await modal(page).getByText('谣言演化规则', { exact: true }).click()
  await expect(modal(page).getByLabel('规则名称 1')).toHaveValue('延长时限')
  await modal(page).getByLabel('时间偏移权重').fill('3')
  await modal(page).getByRole('button', { name: '创建分支' }).click()
  const copy = restore(await download(page, '导出快照'))
  expect(copy.rules.evolution.weights.time).toBe(3)
  expect(copy.rules.evolution.weights.place).toBe(0)
  await button(page, '分支对照').click()
  await expect(page.getByText(/规则差异为谣言演化/)).toBeVisible()
})

test('a custom public agenda appears only as personal prior knowledge and is saved independently', async ({
  page,
}) => {
  await button(page, '世界存档').click()
  await button(page, '新建世界').click()
  await modal(page).getByText('公开日程', { exact: true }).click()
  await button(page, '添加活动').click()
  for (const [key, text] of Object.entries({
    活动名称: '手工课',
    活动时间: '明天下午',
    场地: '美术馆',
    组织者: '美术社',
  })) {
    await modal(page)
      .getByLabel(key + ' 1', { exact: true })
      .fill(text)
  }
  await button(page, '创建世界').click()
  await button(page, '查看居民 林知夏').click()
  await expect(modal(page)).toContainText('手工课')
  await expect(modal(page)).toContainText('尚未收到')
  await page.keyboard.press('Escape')
  const w = restore(await download(page, '导出快照'))
  expect(w.topics.length).toBe(0)
  expect(w.config.agenda?.[0].venue).toBe('美术馆')
  expect(w.residents[5].agenda?.[0].organizer).toBe('美术社')
})

test('100 paired runs in the browser match the CLI and expose genuine schedule-conditioned paths', async ({
  page,
}) => {
  test.setTimeout(90000)
  await button(page, '分支对照').click()
  await button(page, '100 组实验').click()
  const panel = page.getByRole('region', { name: '批量对照' })
  await expect(panel.getByText('100 / 100', { exact: true })).toBeVisible({ timeout: 25000 })
  const result = JSON.parse(await download(page, '导出批量结果'))
  const expected = Array.from({ length: 100 }, (_, seed) => rowFor(campusExperiment(seed)))
  expect(result.runs).toEqual(expected)
  expect(result.paired).toEqual(summarize(expected).paired)
  expect(result.baseline.hits).toBe(0)
  expect(result.relaxed.hits).toBe(0)
  await panel.getByLabel('实验条件').selectOption('agenda')
  await expect(panel.getByRole('button', { name: /种子 80，只有 B/ })).toBeVisible({ timeout: 25000 })
  await panel.getByRole('button', { name: /种子 80，只有 B/ }).click()
  await button(page, '追溯 B 分支').click()
  await expect(modal(page)).toContainText('学校取消夜跑')
  await expect(modal(page)).toContainText('后果推断')
  await modal(page).getByText('规则判定依据').click()
  await expect(modal(page)).toContainText('匹配个人日程')
  await expect(modal(page)).toContainText('3.33%')
  await expect(modal(page)).toContainText('6 种组合')
  await page.keyboard.press('Escape')
  const file = restore(await download(page, '下载 B 快照'))
  expect(file.config.seed).toBe(80)
  expect(file.config.agenda).toHaveLength(4)
  await page.setViewportSize({ width: 360, height: 780 })
  await expect(panel).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await button(page, '模拟实验').click()
  expect(await page.getByRole('slider', { name: '实验时间' }).inputValue()).toBe('5')
})

test('seed-level diagnostics reveal competing hypotheses and count worlds rather than recipients', async ({
  page,
}) => {
  await button(page, '分支对照').click()
  await button(page, '100 组实验').click()
  const region = page.getByRole('region', { name: '批量对照' })
  await region.getByLabel('实验条件').selectOption('agenda')
  await region.getByText('查看演化过程与新说法', { exact: true }).click({ timeout: 25000 })
  const stages = region.getByRole('table', { name: '演化过程' })
  await expect(stages.getByRole('row', { name: /推断进入候选/ })).toContainText('17')
  await expect(stages.getByRole('row', { name: /实际后果推断/ })).toContainText('13')
  const outcomes = region.getByRole('table', { name: '新影响分布' })
  await expect(outcomes.getByRole('row', { name: /学校取消体能训练/ })).toContainText('6')
  await expect(outcomes.getByRole('row', { name: /学校调整夜跑/ })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 700 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('a historical import shows its origin and cannot transplant v1 outcomes to new seeds', async ({
  page,
}) => {
  await button(page, '世界存档').click()
  await page.getByLabel('选择快照文件').setInputFiles('benchmarks/v1/relaxed.snapshot.json')
  await expect(page.getByRole('slider', { name: '实验时间' })).toHaveValue('12')
  await page.reload()
  await button(page, '分支对照').click()
  await expect(page.getByText('旧版历史改写 18 次')).toBeVisible()
  await expect(page.getByText(/人保留 · 旧版记录/)).toBeVisible()
  await button(page, '100 组实验').click()
  await expect(page.getByRole('alert')).toContainText('旧版历史')
  await page.getByLabel('实验条件').selectOption('primary')
  await expect(page.getByRole('button', { name: '种子 44，均未出现' })).toBeVisible({ timeout: 25000 })
})

test('rule files round-trip through the settings UI and an invalid policy leaves the editor unchanged', async ({
  page,
}) => {
  await button(page, '传播规则').click()
  await modal(page).getByText('谣言演化规则', { exact: true }).click()
  await modal(page).getByLabel('时间偏移权重').fill('17')
  const file = await download(page, '导出规则')
  expect(JSON.parse(file).weights.time).toBe(17)
  await button(page, '禁用内置规则').click()
  const loader = modal(page).getByLabel('选择演化规则文件')
  await loader.setInputFiles({ name: 'saved.json', mimeType: 'application/json', buffer: Buffer.from(file) })
  await expect(modal(page).getByLabel('时间偏移权重')).toHaveValue('17')
  await loader.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"weights":{"time":-1}}'),
  })
  await expect(modal(page).getByRole('alert')).toContainText('权重')
  await expect(modal(page).getByLabel('时间偏移权重')).toHaveValue('17')
})

test('a custom scenario goes from JSON to 100 browser pairs, back to CLI and survives a failed import', async ({
  page,
}) => {
  test.setTimeout(60000)
  await button(page, '分支对照').click()
  await button(page, '100 组实验').click()
  const panel = page.getByRole('region', { name: '批量对照' })
  await panel.getByText('实验条件与场景文件', { exact: true }).click({ timeout: 4000 })
  const file = panel.getByLabel('选择场景文件')
  await file.setInputFiles('experiments/custom.json')
  await expect(panel).toContainText('海湾集市')
  await expect(panel.getByText('100 / 100', { exact: true })).toBeVisible({ timeout: 25000 })
  await expect(panel).toContainText('自定义替换直接产生的命中')
  const exported = JSON.parse(await download(page, '导出场景'))
  expect(exported.target).toBe('要买票')
  expect(exported.source).toBe(2)
  const results = JSON.parse(await download(page, '导出批量结果'))
  const { target, ...spec } = exported
  const { pairedExperiment } = await import('../src/core/experiment.ts')
  expect(results.runs).toEqual(
    Array.from({ length: 100 }, (_, seed) => rowFor(pairedExperiment(spec, seed), { phrase: target })),
  )
  await file.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"event":"test","mutationB":4}'),
  })
  await expect(panel.getByRole('alert')).toContainText('介于')
  await expect(panel).toContainText('海湾集市')
  expect(JSON.parse(await download(page, '导出批量结果'))).toEqual(results)
  await page.setViewportSize({ width: 320, height: 740 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('a direct result link opens the requested seed and can save both arms for interactive replay', async ({
  page,
}) => {
  await page.goto('/?study=agenda&seed=80')
  const panel = page.getByRole('region', { name: '批量对照' })
  await expect(panel.getByRole('button', { name: '种子 80，只有 B' })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 25000 },
  )
  await expect(panel.getByRole('heading', { name: /种子 80/ })).toBeVisible()
  await button(page, '保存这组并对照').click()
  await expect(panel).not.toBeVisible()
  await expect(page.getByText(/相同初始条件和投放记录 · Seed 80/)).toBeVisible()
  await expect(page.getByRole('heading', { name: '出现“学校取消夜跑”', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看终局' }).last().click()
  await page.getByRole('slider', { name: '实验时间' }).fill('3')
  const snapshot = restore(await download(page, '导出快照'))
  expect(snapshot.config.seed).toBe(80)
  expect(snapshot.rules.mutation).toBe(0.8)
  expect(snapshot.messages.some((m) => m.impact === '学校取消夜跑')).toBe(true)
  await page.goto('/')
  await button(page, '世界存档').click()
  await expect(page.getByText('4 份存档')).toBeVisible()
  await page.goto('/?study=primary')
  await expect(page.getByLabel('实验条件')).toHaveValue('primary')
  await expect(page.getByRole('button', { name: '种子 80，均未出现' })).toBeVisible({ timeout: 25000 })
})
