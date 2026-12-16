import { expect, type Page, test } from '@playwright/test'
import { body, map, newDocument, openSample, saved, text } from './helpers.ts'

const box = (page: Page) => page.getByRole('searchbox', { name: 'Search through time' })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Search through time' })
const results = (page: Page) => panel(page).getByRole('listitem')
const shown = (page: Page) => map(page).getAttribute('aria-valuenow')
const open = async (page: Page, query: string) => {
  await page.keyboard.press('Control+Shift+f')
  await expect(box(page)).toBeFocused()
  await page.keyboard.type(query)
}

test('finds text that is gone, lights up its versions, and goes there', async ({ page }) => {
  await openSample(page)
  await open(page, 'SLOWLY')
  await expect(panel(page)).toContainText('In 8 of 13 versions')
  await expect(results(page)).toHaveCount(2)
  await expect(results(page).nth(0)).toContainText('Appeared')
  await expect(results(page).nth(0)).toContainText('came in slowly.')
  await expect(results(page).nth(1)).toContainText('Disappeared')
  await expect(map(page).locator('[data-lit]')).toHaveCount(8)
  expect(await text(page)).not.toContain('slowly')

  await results(page).nth(0).getByRole('button').click()
  expect(await shown(page)).toBe('1')
  await expect(body(page).locator('.find')).toHaveText(['slowly'])
  await results(page).nth(1).getByRole('button').click()
  expect(await shown(page)).toBe('7')
  await expect(body(page).locator('.find')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(body(page)).toBeFocused()
  await expect(map(page).locator('[data-lit]')).toHaveCount(0)
})

test('matching case, no matches, and an empty box', async ({ page }) => {
  await openSample(page)
  await open(page, 'Slowly')
  await panel(page).getByRole('button', { name: 'Match case' }).click()
  await expect(panel(page)).toContainText('Never in this document')
  await box(page).fill('')
  await expect(panel(page)).not.toContainText('Never')
  await expect(map(page).locator('[data-lit]')).toHaveCount(0)
})

test('results follow new writing, and starting from selected text', async ({ page }) => {
  await newDocument(page, 'one lantern')
  await page.keyboard.press('Control+Shift+ArrowLeft')
  await page.keyboard.press('Control+Shift+f')
  await expect(box(page)).toHaveValue('lantern')
  await expect(results(page)).toHaveCount(1)
  await body(page).click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('gone')
  await expect(results(page)).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(body(page).locator('.find')).toHaveCount(1)
})

test('by keyboard alone, and down to the phrase in a long text', async ({ page }) => {
  await newDocument(page)
  const long = `${'A line of text.\n'.repeat(300)}The needle is here.\n${'A line of text.\n'.repeat(300)}`
  await body(page).evaluate((el, t) => {
    const data = new DataTransfer()
    data.setData('text/plain', t)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, long)
  await saved(page)
  await expect(body(page).getByText('needle')).toHaveCount(0)
  await open(page, 'needle')
  await expect(results(page)).toHaveCount(1)
  await page.keyboard.press('ArrowDown')
  await expect(results(page).getByRole('button')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(body(page).locator('.find')).toBeInViewport()
  await page.keyboard.press('ArrowUp')
  await expect(box(page)).toBeFocused()
  // Matches are drawn for what is on screen, so scrolling has to draw more.
  await page.keyboard.press('Control+a')
  await page.keyboard.type('line of')
  await expect(body(page).locator('.find').first()).toBeVisible()
  await body(page).evaluate((el) => { el.closest('.cm-scroller')!.scrollTop = 0 })
  await expect(body(page).locator('.cm-line').first()).toBeInViewport()
  await expect(body(page).locator('.cm-line').first().locator('.find')).toHaveText('line of')
})
