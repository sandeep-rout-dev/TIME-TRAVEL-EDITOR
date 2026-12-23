// Plays docs/DEMO.md step by step, so that it can't fail in front of someone.
import { expect, test } from '@playwright/test'
import { body, map, saved, text } from './helpers.ts'

test('the two-minute demo works as written', async ({ page }) => {
  // 1. The start page
  await page.goto('/')
  const drafts = page.getByRole('slider', { name: 'Drafts of this headline' })
  await drafts.scrollIntoViewIfNeeded()
  const b = (await drafts.boundingBox())!
  const heading = page.getByRole('heading', { level: 1 })
  await page.mouse.move(b.x + b.width * 0.79, b.y + 60)
  const now = await heading.innerText()
  await page.mouse.move(b.x + b.width * 0.04, b.y + 60, { steps: 10 })
  await expect(heading).not.toHaveText(now)

  // 2. Write, go back, write something else
  await page.getByRole('link', { name: 'Open the app' }).first().click()
  await page.getByRole('button', { name: 'New document' }).first().click()
  await saved(page)
  await page.keyboard.insertText('The ship left at dawn.')
  await page.waitForTimeout(1200)
  await page.keyboard.insertText(' Everyone waved.')
  await saved(page)
  await page.keyboard.press('Control+z')
  expect(await text(page)).toBe('The ship left at dawn.')
  await page.keyboard.insertText(' Nobody came.')
  await saved(page)
  expect(await text(page)).toBe('The ship left at dawn. Nobody came.')
  const stop = (v: number, row: number) => map(page).boundingBox().then((m) => ({ x: m!.x + 28 + v * 60, y: m!.y + 34 + row * 42 }))
  const old = await stop(2, 0)
  await page.mouse.click(old.x, old.y)
  await expect.poll(() => text(page)).toBe('The ship left at dawn. Everyone waved.')

  // 3. Search through time
  await page.goto('/app')
  await page.getByRole('link', { name: 'Harbour, late' }).click()
  await saved(page)
  await page.getByRole('button', { name: 'Search time' }).click()
  await page.keyboard.type('slowly')
  const found = page.getByRole('complementary', { name: 'Search through time' })
  await expect(found).toContainText('In 8 of 13 versions')
  expect(await text(page)).not.toContain('slowly')
  await found.getByRole('listitem').first().getByRole('button').click()
  await expect.poll(() => text(page)).toContain('came in slowly')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Back to latest' }).click()

  // 4. Merge
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await expect(page.getByText('1 conflict to settle')).toBeVisible()
  await page.getByRole('button', { name: 'Keep both' }).click()
  await page.getByRole('button', { name: 'Merge', exact: true }).click()
  await expect(body(page)).toContainText('We went home barefoot.')
  await saved(page)

  // 5. Under the hood
  await page.goto('/under-the-hood')
  await expect(page.getByTestId('sharing')).toContainText('Version 13 shares 47 of its 55 nodes with version 12.')

  // 6. The benchmarks
  await page.goto('/docs/benchmarks#comparison')
  await expect(page.getByRole('heading', { name: 'Beside simpler methods' })).toBeInViewport()
  await expect(page.locator('figure', { hasText: 'Memory against speed' })).toBeVisible()
})
