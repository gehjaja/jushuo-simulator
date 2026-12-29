import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { restore } from '../src/core/snapshot.ts'
import { conditions } from '../src/conditions.ts'
import { rosters } from '../src/core/knowledge.ts'
import { runSample } from '../src/coverage-run.ts'
import { prepare } from '../src/coverage.ts'
import { summarizeCell } from '../src/coverage-stats.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download')
  await button(page, name).click()
  return readFile(await (await pending).path(), 'utf8')
}
const route = '/?knowledge=holdout&mode=independent&coverage=50&seed=216'
test('direct entry, observed sample, personal activity and identical counterfactual replay in Compare', async ({
  page,
}) => {
  await page.goto(route)
  await expect(page.getByRole('heading', { name: '知情实验' })).toBeVisible()
  const stats = page.getByRole('region', { name: '目标传出统计' })
  await expect(stats).toContainText('0.3%')
  await expect(stats).toContainText('1.8%')
  await expect(stats).toContainText('0.000061')
  await expect(page.getByLabel('复盘种子', { exact: true })).toHaveValue('216')
  const sample = runSample(prepare(conditions()[1].spec), { mode: 'independent', percent: 50 }, 216)
  expect(restore(await download(page, '导出快照'))).toEqual(sample.pair.relaxed)
  await button(page, '查看传播链').click()
  await expect(page.getByRole('dialog')).toContainText('学校取消夜跑')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /顾然，事前知情/ }).click()
  await expect(page.getByRole('region', { name: '居民知情名单' })).toContainText('夜跑')
  await button(page, '对照移除结果').click()
  await expect(page.getByRole('heading', { name: '分支对照' })).toBeVisible()
  await expect(page.locator('.comparison-info')).toContainText('顾然')
  await expect(page.locator('.comparison-info')).toContainText('夜跑')
  await expect(page.getByLabel('分支 B', { exact: true }).locator('option:checked')).toContainText(
    '移除一条日程',
  )
  const data = JSON.parse(await download(page, '导出对照'))
  expect(data.sameOrigin).toBe(false)
  expect(data.firstDivergence.actor).toBe(17)
  expect(data.branches[1].match).toBeNull()
  await page.reload()
  await button(page, '分支对照').click()
  await button(page, '查看终局').nth(1).click()
  expect(restore(await download(page, '导出快照'))).toEqual(sample.relaxed.counter)
})
test('full presets are available offline. Group, assignment, levels and arbitrary seeds work on narrow screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.context().setOffline(true)
  await page.setContent(await readFile('dist/jushuo.html', 'utf8'))
  await button(page, '知情实验').click()
  await page.getByLabel('种子组', { exact: true }).selectOption('repeat')
  await button(page, '整份分配').click()
  await page.getByRole('button', { name: /知情比例 100%/ }).click()
  await page.getByLabel('复盘种子', { exact: true }).fill('80')
  await page.getByLabel('复盘种子', { exact: true }).press('Enter')
  await page.getByRole('button', { name: /分支 B 复盘/ }).click()
  await expect(page.getByRole('region', { name: '单次复盘' })).toContainText('程野')
  await expect(page.getByRole('region', { name: '目标传出统计' })).toContainText('2%')
  await page.getByLabel('图表指标').selectOption('inferred')
  await page.getByRole('button', { name: /知情比例 0%/ }).click()
  await expect(page.getByRole('region', { name: '单次复盘' })).toContainText('未传出')
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).resolves.toBe(true)
  await button(page, '导出数据').click()
  expect(JSON.parse(await download(page, '汇总 JSON'))).toEqual(
    JSON.parse(await readFile('experiments/knowledge-results.json', 'utf8')),
  )
})
test('manual assignments follow their activity after removal and survive a reload. V2 progress stays intact', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.setItem('jushuo:workspace:v2', localStorage.getItem('jushuo:workspace:v3')!)
    localStorage.removeItem('jushuo:workspace:v3')
  })
  await page.reload()
  await button(page, '世界存档').click()
  await button(page, '新建世界').click()
  await page.getByText('公开日程', { exact: true }).click()
  await button(page, '载入校园日程').click()
  await page.getByLabel('日程分配').selectOption('independent')
  await page.getByLabel('每项知情比例').fill('0')
  await page.getByLabel('日程分配').selectOption('manual')
  await page.getByLabel('指定活动').selectOption('1')
  await button(page, '林知夏知情').click()
  await button(page, '移除活动 1').click()
  await button(page, '创建世界').click()
  await page.reload()
  const w = restore(await download(page, '导出快照'))
  expect(w.format).toBe('jushuo/3')
  expect(rosters(w)).toEqual([[0], [], []])
  expect(w.residents[0].agenda![0].activity).toBe('体能训练')
  expect(w.residents[1].agenda).toBeUndefined()
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('jushuo:workspace:v2')!).runs.length),
  ).toBe(2)
})
test('custom scenario sweep matches the headless run and exports a reusable scene', async ({ page }) => {
  const workers: string[] = []
  page.on('worker', (w) => workers.push(w.url()))
  await page.goto(route)
  await button(page, '自定义实验').click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('实验场景', { exact: true }).selectOption('transfer')
  await modal.getByLabel('起始种子').fill('79')
  await modal.getByLabel('种子数量').fill('3')
  await button(page, '开始实验').click()
  await expect(page.getByText('文化馆取消合唱排练', { exact: true }).first()).toBeVisible({ timeout: 30000 })
  expect(workers).toHaveLength(1)
  expect(workers[0]).toMatch(/^(blob:|data:)/)
  await expect.poll(() => page.workers().length).toBe(0)
  await button(page, '导出数据').click()
  const summary = JSON.parse(await download(page, '汇总 JSON'))
  const scenario = JSON.parse(await download(page, '场景 JSON'))
  const d = prepare(conditions()[4].spec)
  expect(scenario).toEqual(d.spec)
  const rows = [79, 80, 81].map((seed) => runSample(d, { mode: 'independent', percent: 50 }, seed).row)
  expect(summary.series.custom.cells['independent-50']).toEqual(summarizeCell(rows))
  expect((await download(page, '逐对 CSV')).trim().split('\n').length).toBe(37)
  await page.keyboard.press('Escape')
  await button(page, '保存双分支').click()
  await expect(page.getByRole('heading', { name: '分支对照' })).toBeVisible()
  await expect(page.locator('.compare')).toContainText('文化馆取消合唱排练')
})

test('a browser that disallows workers can still run a custom study offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.evaluate(() => Object.defineProperty(window, 'Worker', { value: undefined }))
  await page.setContent(await readFile('dist/jushuo.html', 'utf8'))
  await button(page, '知情实验').click()
  await button(page, '自定义实验').click()
  await page.getByLabel('种子数量').fill('1')
  await page.getByLabel('起始种子').fill('216')
  await button(page, '开始实验').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await button(page, '导出数据').click()
  const data = JSON.parse(await download(page, '汇总 JSON'))
  const sample = runSample(prepare(conditions()[1].spec), { mode: 'independent', percent: 50 }, 216)
  expect(data.series.custom.cells['independent-50']).toEqual(summarizeCell([sample.row]))
})

test('alternative consequences use actual delivery paths and switching the inspected phrase cannot affect a world', async ({
  page,
}) => {
  await page.goto(route)
  const original = await download(page, '导出快照')
  await page.getByText('其他推断与移除结果', { exact: true }).click()
  const section = page.getByRole('region', { name: '全部后果推断' })
  await expect(section).toContainText('学校取消体能训练')
  await expect(page.getByText(/平均失真率上升 12 次，持平 6 次，下降 0 次/)).toBeVisible()
  await section.getByRole('button', { name: /B.*学校取消体能训练/ }).click()
  await expect(page.getByRole('dialog')).toContainText('学校取消体能训练')
  await page.keyboard.press('Escape')
  expect(await download(page, '导出快照')).toBe(original)
})

test('an exact 168-character claim stays separate from the shorter literal search and can be restored', async ({
  page,
}) => {
  const scene = JSON.parse(await readFile('experiments/parallel-sources.json', 'utf8'))
  const claim = 'P'.repeat(48) + 'A'.repeat(40) + 'Z'.repeat(80)
  scene.config.agenda[0].organizer = 'P'.repeat(48)
  scene.config.agenda[0].activity = 'Z'.repeat(80)
  scene.rules.evolution.responses = ['A'.repeat(40)]
  scene.event.text = '渡口维护通知'.repeat(100)
  await page.setViewportSize({ width: 320, height: 722 })
  await page.goto(route)
  await button(page, '自定义实验').click()
  await page.getByLabel('导入知情实验场景').setInputFiles({
    name: 'long.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(scene)),
  })
  const dialog = page.getByRole('dialog')
  const source = dialog.getByRole('textbox', { name: '事件原文', exact: true })
  await expect(source).toHaveValue(scene.event.text)
  await source.fill(scene.event.text + '。')
  await expect(dialog.getByLabel('地点', { exact: true })).toHaveValue('码头')
  await expect(dialog.getByLabel('影响', { exact: true })).toHaveValue(scene.event.impact)
  await page.getByLabel('种子数量').fill('1')
  await button(page, '开始实验').click()
  await button(page, '保存双分支').click()
  const observation = async () => JSON.parse(await download(page, '导出对照')).observation
  await expect(observation()).resolves.toEqual({ mode: 'impact', phrase: claim })
  await button(page, '追踪说法').click()
  const input = page.getByLabel('追踪词句')
  await expect(input).toHaveValue('')
  await expect(button(page, '应用追踪')).toBeDisabled()
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).resolves.toBe(true)
  await input.fill('ZZZ')
  await button(page, '应用追踪').click()
  await expect(observation()).resolves.toEqual({ mode: 'literal', phrase: 'ZZZ' })
  await button(page, '恢复默认追踪').click()
  await expect(observation()).resolves.toEqual({ mode: 'impact', phrase: claim })
})

test('switching the sender removes inferred private vocabulary but preserves manual corrections', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, '世界存档').click()
  await button(page, '新建世界').click()
  const popup = page.getByRole('dialog')
  await popup.getByText('公开日程', { exact: true }).click()
  await button(page, '添加活动').click()
  for (const [key, text] of Object.entries({
    活动时间: '雨季首日',
    场地: '南港西岸',
    组织者: '航运社',
    活动名称: '采风',
  })) {
    await popup.getByLabel(key + ' 1', { exact: true }).fill(text)
  }
  await page.getByLabel('日程分配').selectOption('manual')
  await button(page, '全不选').click()
  await button(page, '林知夏知情').click()
  await button(page, '创建世界').click()
  await button(page, '投放事件').click()
  await popup.getByLabel('事件原文', { exact: true }).fill('雨季首日例行维护，仅关闭南港西岸两小时')
  await button(page, '结构化').click()
  await expect(popup.getByLabel('地点', { exact: true })).toHaveValue('南港西岸')
  await popup.getByLabel('事件', { exact: true }).fill('管理处例行维护')
  await popup.getByLabel('事件源', { exact: true }).selectOption('1')
  await expect(popup.getByLabel('地点', { exact: true })).toHaveValue('未说明')
  await expect(popup.getByLabel('时间', { exact: true })).toHaveValue('未说明')
  await expect(popup.getByLabel('事件', { exact: true })).toHaveValue('管理处例行维护')
})

test('a rule change in the study editor is isolated and cancelled sweeps never replace the comparison', async ({
  page,
}) => {
  await page.goto(route)
  const original = await download(page, '导出快照')
  await button(page, '自定义实验').click()
  await page.getByText('实验分支与事件源', { exact: true }).click()
  await page.getByLabel('B 篡改倾向', { exact: true }).fill('20')
  await page.getByLabel('种子数量').fill('1000')
  await button(page, '开始实验').click()
  await expect.poll(() => page.workers().length).toBe(1)
  await button(page, '停止实验').click()
  await expect.poll(() => page.workers().length).toBe(0)
  await expect(page.getByLabel('B 篡改倾向', { exact: true })).toHaveValue('20')
  await page.getByLabel('种子数量').fill('1')
  await page.getByLabel('起始种子').fill('331')
  await button(page, '开始实验').click()
  await expect(page.getByRole('region', { name: '目标传出统计' })).toContainText('无变化')
  await button(page, '导出数据').click()
  const data = JSON.parse(await download(page, '汇总 JSON'))
  const cell = data.series.custom.cells['independent-50']
  expect(cell.baseline).toEqual(cell.relaxed)
  await page.keyboard.press('Escape')
  await button(page, '模拟实验').click()
  expect(JSON.parse(await download(page, '导出快照')).config.seed).toBe(20250204)
  await button(page, '知情实验').click()
  await page.getByLabel('种子组').selectOption('holdout')
  expect(await download(page, '导出快照')).toBe(original)
})

test('a high-frequency custom claim leaves all seven pairs of chart values readable on narrow screens', async ({
  page,
}) => {
  await page.goto(route)
  await button(page, '自定义实验').click()
  await page.getByLabel('实验场景', { exact: true }).selectOption('parallel')
  await page.getByLabel('种子数量').fill('120')
  await button(page, '开始实验').click()
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30000 })
  const chart = page.getByRole('region', { name: '知情比例与传播' })
  await expect(chart.getByRole('button', { name: /知情比例 100%.*A 120/ })).toBeVisible()
  for (const width of [320, 801, 967, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    const labels = chart.locator('.kn-category b')
    await expect(labels).toHaveCount(14)
    expect(
      await labels.evaluateAll((elements) => {
        const boxes = elements.map((el) => el.getBoundingClientRect())
        return boxes.every(
          (a, i) =>
            a.width > 0 &&
            boxes
              .slice(i + 1)
              .every((b) => a.right <= b.left || b.right <= a.left || a.top >= b.bottom || b.top >= a.bottom),
        )
      }),
    ).toBe(true)
  }
})
