import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { restore } from '../src/society/snapshot.ts'
import { resumeComparison } from '../src/society/parallel.ts'
const button = (p: Page, name: string) =>
  p.getByRole('button', {
    name: ['切换剧本', '切换身份', '自定义实验', '神明', '居民'].includes(name)
      ? new RegExp('^' + name)
      : name,
    exact: true,
  })
const go = (p: Page, name: string) => button(p, name).click()
const clock = (p: Page) => p.getByRole('slider', { name: '社会时间' })
const dialog = (p: Page) => p.getByRole('dialog')
const start = (p: Page) => p.goto('/?society=morning&seed=42&t=1')
async function download(p: Page, label: string) {
  const item = p.waitForEvent('download')
  await go(p, label)
  return readFile(await (await item).path(), 'utf8')
}
test('opens the social laboratory, follows five layers of cognition and replays the timeline', async ({
  page: p,
}) => {
  await p.goto('/')
  await go(p, '社会实验室')
  await expect(p.getByRole('button', { name: /^选择居民 / })).toHaveCount(30)
  await go(p, '选择居民 陈宇')
  const mind = p.getByRole('region', { name: '居民认知' })
  await expect(mind).toContainText('陈宇')
  for (const layer of ['客观事实', '我知道的', '我相信的', '我认为别人相信的', '我的行动'])
    await expect(mind).toContainText(layer)
  await go(p, '回到起点')
  await expect(clock(p)).toHaveValue('0')
  await go(p, '单步推进')
  await expect(clock(p)).toHaveValue('1')
  await expect(mind).toContainText('不去上课')
  await expect(p.getByRole('region', { name: '社会指标' })).toContainText('30')
  await p.getByLabel('演进速度').selectOption('4')
  await go(p, '开始演进')
  await expect(clock(p)).toHaveValue('12', { timeout: 9000 })
  await go(p, '上一步')
  await expect(clock(p)).toHaveValue('11')
  await go(p, '传播实验')
  await expect(button(p, '模拟实验')).toHaveAttribute('aria-current', 'page')
})
test('a private resident can check a rumor but cannot inspect another mind or the hidden record', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '切换身份')
  await go(p, '居民')
  await p.getByLabel('扮演居民').selectOption('3')
  await go(p, '进入居民模式')
  await expect(p.getByRole('main')).toContainText('张辰')
  await expect(p.locator('body')).not.toContainText('教务处排课表')
  for (const label of ['消息溯源', '平行世界', '干预世界', '实验存档', '切换剧本'])
    await expect(button(p, label)).toHaveCount(0)
  await p.getByLabel('选择行动').selectOption('no')
  await p.getByLabel('交流方式').selectOption('check')
  await go(p, '提交并推进一步')
  await expect(p.getByRole('main')).toContainText('教务处排课表')
  await expect(p.getByRole('main')).toContainText('申请查阅记录')
  await go(p, '结束扮演')
  await expect(button(p, '平行世界')).toBeVisible()
})
test('god interventions create a second topic, preserve local state, erase and restore from a snapshot', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '切换身份')
  await go(p, '神明')
  await go(p, '进入神明模式')
  await go(p, '干预世界')
  await go(p, '新事件')
  await p.getByLabel('待判断的说法').fill('明天校车停运')
  await p.getByLabel('客观记录').fill('公交公司维持原班次')
  await p.getByLabel('相信时的行动').fill('改骑车')
  await p.getByLabel('另一个行动').fill('继续乘车')
  await go(p, '投放事件')
  await expect(p.getByLabel('当前议题')).toHaveValue('1')
  await go(p, '单步推进')
  await go(p, '实验存档')
  const json = await download(p, '导出世界快照')
  expect(restore(json).issues[1].claim).toBe('明天校车停运')
  await p.keyboard.press('Escape')
  await go(p, '干预世界')
  await go(p, '档案')
  await go(p, '删除原始记录')
  await go(p, '确认删除档案')
  await expect(p.getByRole('main')).toContainText('原始记录已删除')
  await go(p, '实验存档')
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'world.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await expect(dialog(p)).toHaveCount(0)
  await expect(p.getByRole('main')).toContainText('公交公司维持原班次')
  await p.reload()
  await expect(clock(p)).toHaveValue('2')
  await expect(p.getByLabel('当前议题')).toHaveValue('1')
})
test('trace a transmission, inspect organizations and compare four synchronized worlds', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '单步推进')
  await go(p, '消息溯源')
  await expect(p.getByRole('region', { name: '消息链' })).toContainText('原始来源')
  await expect(p.getByRole('region', { name: '来源核对' })).toContainText('独立来源')
  await go(p, '关系演化')
  await expect(p.getByRole('main')).toContainText('居民组织')
  await expect(p.getByRole('main')).toContainText('意见领袖')
  await go(p, '平行世界')
  for (const name of ['基准世界', '信息公开', '核验机构', '短期记忆'])
    await expect(p.getByRole('main')).toContainText(name)
  await p.getByLabel('分支起点', { exact: true }).selectOption('1')
  await go(p, '重建四个世界')
  await go(p, '同步单步')
  await expect(p.getByLabel('对照时间')).toHaveValue('2')
  await go(p, '运行至结束')
  await expect(p.getByLabel('对照时间')).toHaveValue('12')
  const raw = await download(p, '导出对照回放')
  expect(resumeComparison(raw).fork).toBe(1)
  const md = await download(p, '导出差异报告')
  expect(md).toContain('行动差值')
  await go(p, '查看世界 B')
  await expect(clock(p)).toHaveValue('12')
})
test('switch scenes, launch a custom claim and return to an earlier world', async ({ page: p }) => {
  await start(p)
  await go(p, '切换剧本')
  for (const name of [
    '最后一张选票',
    '没有人愿意开团',
    '第一个说真话的人',
    '完美的谎言',
    '消失的历史',
    '巴别塔',
    '乌托邦',
  ])
    await expect(dialog(p)).toContainText(name)
  await go(p, '自定义实验')
  await p.getByLabel('待判断的说法').fill('江边将举行读书会')
  await p.getByLabel('人口数量').fill('12')
  await go(p, '创建实验')
  await expect(clock(p)).toHaveValue('0')
  await expect(p.getByRole('button', { name: /^选择居民 / })).toHaveCount(12)
  await expect(p.getByRole('main')).toContainText('江边将举行读书会')
  await go(p, '实验存档')
  await p
    .getByRole('button', { name: /载入 早八取消了吗/ })
    .first()
    .click()
  await expect(clock(p)).toHaveValue('1')
  await expect(p.getByRole('main')).toContainText('早八')
})
test('the five relays and 100-seed browser study reproduce the model and expose paired data', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '消息溯源')
  await go(p, '打开同源示例')
  const count = p.getByRole('region', { name: '来源核对' })
  await expect(count).toContainText('至少 5 位发言者')
  await expect(count).toContainText('35.4%')
  await go(p, '平行世界')
  await p.getByLabel('对照方案').selectOption('behavior')
  await p.getByLabel('分支起点', { exact: true }).selectOption('1')
  await go(p, '重建四个世界')
  await go(p, '同步单步')
  await go(p, '查看世界 C')
  await expect(p.getByRole('region', { name: '居民认知' })).toContainText('79.0%')
  await start(p)
  await go(p, '平行世界')
  await go(p, '批量复核')
  await go(p, '运行 100 组')
  await expect(dialog(p)).toContainText('100 组已完成', { timeout: 35000 })
  const csv = await download(p, '导出配对 CSV')
  expect(csv.trim().split('\n')).toHaveLength(401)
  await expect(dialog(p)).toContainText('40.73%')
})
test('returning from a branch preserves the source world, topic, fork, plan and running position, even after reload', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '消息溯源')
  await go(p, '打开同源示例')
  await go(p, '平行世界')
  await p.getByLabel('对照方案').selectOption('behavior')
  await p.getByLabel('分支起点', { exact: true }).selectOption('1')
  await go(p, '重建四个世界')
  await go(p, '同步单步')
  const raw = await download(p, '导出对照回放')
  await go(p, '查看世界 C')
  await go(p, '单步推进')
  await expect(clock(p)).toHaveValue('3')
  await p.reload()
  await go(p, '返回四世界对照')
  await expect(p.getByLabel('分支起点', { exact: true })).toHaveValue('1')
  await expect(p.getByLabel('对照时间')).toHaveValue('2')
  await expect(p.getByLabel('对照方案')).toHaveValue('behavior')
  await expect(p.getByRole('main')).toContainText('校园巴士本周末停运')
  expect(await download(p, '导出对照回放')).toBe(raw)
  await go(p, '社会现场')
  await expect(clock(p)).toHaveValue('2')
  await expect(p.getByRole('region', { name: '居民认知' })).toContainText('35.4%')
})
test('a later intervention is retained by the default fork, and the selected topic survives export and import', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '切换身份')
  await go(p, '神明')
  await go(p, '进入神明模式')
  await go(p, '干预世界')
  await go(p, '新事件')
  for (const [k, v] of Object.entries({
    待判断的说法: '图书馆闭馆',
    客观记录: '仍在开放',
    相信时的行动: '回家',
    另一个行动: '自习',
  })) {
    await p.getByLabel(k).fill(v)
  }
  await go(p, '投放事件')
  await go(p, '单步推进')
  await p.getByLabel('当前议题').selectOption('0')
  await go(p, '平行世界')
  await expect(p.getByLabel('分支起点', { exact: true })).toHaveValue('1')
  const raw = await download(p, '导出对照回放')
  await go(p, '实验存档')
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'parallel.json', mimeType: 'application/json', buffer: Buffer.from(raw) })
  await expect(p.getByRole('main')).toContainText('明天的早八课取消了')
  await expect(p.getByLabel('分支起点', { exact: true })).toHaveValue('1')
})
test('a resident can start blind from a link and from the scene picker without visiting the fact panel', async ({
  page: p,
}) => {
  await p.goto('/?society=morning&resident=4&seed=42')
  await expect(p.getByRole('heading', { name: '我是苏晴' })).toBeVisible()
  await expect(p.locator('body')).not.toContainText('教务处排课表')
  await expect(p.getByRole('main')).toContainText('待处理 1 条')
  await p.reload()
  await expect(p.getByRole('heading', { name: '我是苏晴' })).toBeVisible()
  await go(p, '结束扮演')
  await go(p, '切换剧本')
  await p.getByRole('button', { name: /^完美的谎言/ }).click()
  await p.getByLabel('进入身份').selectOption('resident')
  await p.getByLabel('扮演居民').selectOption('1')
  await go(p, '创建实验')
  await expect(p.getByRole('heading', { name: '我是陈宇' })).toBeVisible()
  await expect(p.locator('body')).not.toContainText('补贴申请窗口仍在正常受理')
  await p.getByLabel('交流方式').selectOption('assert')
  await p.getByLabel('消息内容').fill('我还要先问问')
  await go(p, '提交并推进一步')
  await expect(p.getByRole('main')).toContainText('我还要先问问')
})
test('the script experiment separates early uptake from a lasting endpoint, then tests a volunteer', async ({
  page: p,
}) => {
  await start(p)
  await go(p, '平行世界')
  await p.getByLabel('对照方案').selectOption('script')
  await go(p, '重建四个世界')
  await go(p, '运行至结束')
  await expect(p.getByRole('main')).toContainText('查证 0%')
  const md = await download(p, '导出差异报告')
  expect(md).toContain('其中 30 人私下不信')
  await go(p, '切换剧本')
  await p.getByRole('button', { name: /^没有人愿意开团/ }).click()
  await go(p, '创建实验')
  await go(p, '平行世界')
  await p.getByLabel('对照方案').selectOption('script')
  await go(p, '重建四个世界')
  await go(p, '同步单步')
  await expect(p.getByRole('main')).toContainText('1 人先报名')
  expect(resumeComparison(await download(p, '导出对照回放')).lanes[1].world.people[0].minds[0].act).toBe(true)
})
