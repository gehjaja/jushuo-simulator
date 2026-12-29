import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

async function audit(page: Page, name: string) {
  // Scan the settled panel. Its short opening animation changes the opacity.
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    )
  })
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const issues = result.violations.map((v) => ({
    id: v.id,
    items: v.nodes.slice(0, 5).map((n) => [n.target.join(' '), n.failureSummary]),
  }))
  expect.soft(issues, name).toEqual([])
}

test('the main lab, inspector, comparison and archive expose accessible controls and readable contrast', async ({
  page,
}) => {
  await page.goto('/')
  for (const name of ['模拟实验', '查看居民 林知夏', '分支对照', '世界存档']) {
    await page.getByRole('button', { name, exact: true }).click()
    await audit(page, name)
    if (name.startsWith('查看居民')) await page.keyboard.press('Escape')
  }
})

test('expanded evolution settings and the 100-seed matrix are accessible', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '传播规则' }).click()
  await page.getByText('谣言演化规则', { exact: true }).click()
  await page.getByRole('button', { name: '添加替换规则' }).click()
  await audit(page, '演化规则')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '分支对照' }).click()
  await page.getByRole('button', { name: '100 组实验' }).click()
  await page.getByLabel('实验条件').selectOption('agenda')
  await expect(page.getByRole('button', { name: /种子 44，只有 A/ })).toBeVisible({ timeout: 25000 })
  await page.getByText('查看演化过程与新说法', { exact: true }).click()
  await page.getByText('实验条件与场景文件', { exact: true }).click()
  await audit(page, '种子矩阵')
})

test('knowledge chart, paired outcomes, personal rosters and experiment form are accessible', async ({
  page,
}) => {
  await page.goto('/?knowledge=holdout')
  await page.getByRole('region', { name: '目标传出统计' }).waitFor()
  await page.getByText('其他推断与移除结果', { exact: true }).click()
  await audit(page, '知情实验')
  await page.getByRole('button', { name: '自定义实验', exact: true }).click()
  await page.getByText('公开日程', { exact: true }).click()
  await audit(page, '自定义知情实验')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: '世界存档', exact: true }).click()
  await page.getByRole('button', { name: '新建世界', exact: true }).click()
  await page.getByText('公开日程', { exact: true }).click()
  await page.getByRole('button', { name: '载入校园日程' }).click()
  await page.getByLabel('日程分配').selectOption('manual')
  await audit(page, '手动分配日程')
})
