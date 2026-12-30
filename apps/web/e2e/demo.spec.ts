// Plays docs/DEMO.md step by step, so that it can't fail in front of someone.
import { expect, test } from '@playwright/test'
import { code, saved, text, timeline } from './helpers.ts'

test('the two-minute demo works as written', async ({ page }) => {
  // 1. The start page
  await page.goto('/')
  await timeline(page).scrollIntoViewIfNeeded()
  const from = (await page.locator('[data-entry="11"]').boundingBox())!
  const to = (await page.locator('[data-entry="9"]').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
  await expect(page.locator('.cm-gone')).toContainText('get size()')
  await page.mouse.up()

  // 2. Write, go back, write something else
  await page.getByRole('link', { name: 'Launch editor' }).first().click()
  await page.getByRole('button', { name: 'New project' }).first().click()
  await expect(page.getByRole('treeitem', { name: 'main.js' })).toBeVisible()
  await code(page).click()
  await page.keyboard.type("const ship = 'left'")
  await page.waitForTimeout(1200)
  await page.keyboard.type(' // everyone waved')
  await saved(page)
  while ((await text(page)).includes('//')) await page.keyboard.press('Control+z')
  await page.keyboard.type(' // nobody came')
  await saved(page)
  if (!(await page.getByRole('tab', { name: 'Branches' }).isVisible())) await page.keyboard.press('Alt+h')
  await page.getByRole('tab', { name: 'Branches' }).click()
  await page.getByRole('button', { name: /^Main/i }).click()
  await expect.poll(() => text(page)).toBe("const ship = 'left' // everyone waved")

  // 3. Search through time
  await page.goto('/app')
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(code(page)).toContainText('new Queue()')
  await page.keyboard.press('Control+Shift+f')
  await page.keyboard.type('get size()')
  await page.getByRole('button', { name: 'All of time' }).click()
  await page.getByRole('button', { name: /^Went/ }).click()
  await expect(page.locator('.cm-gone')).toContainText('get size()')
  await page.keyboard.press('Escape')

  // 4. Merge
  await page.getByRole('button', { name: 'Merge a branch' }).first().click()
  await expect(page.getByText('1 question left')).toBeVisible()
  await page.getByLabel('Keep both').check()
  await page.getByRole('region', { name: 'Merge', exact: true }).getByRole('button', { name: 'Merge', exact: true }).click()
  await expect(page.getByText('Merged heap.')).toBeVisible()
  await saved(page)

  // 5. Under the hood
  await page.goto('/under-the-hood')
  await page.getByRole('combobox', { name: 'File' }).selectOption({ label: 'src/queue.js' })
  await expect(page.getByTestId('sharing')).toContainText(/shares \d+ of its \d+ nodes/)

  // 6. The benchmarks
  await page.goto('/docs/benchmarks#comparison')
  await expect(page.getByRole('heading', { name: 'Beside simpler methods' })).toBeInViewport()
  await expect(page.locator('figure', { hasText: 'Memory against speed' })).toBeVisible()
})
