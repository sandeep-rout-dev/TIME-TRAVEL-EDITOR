import { expect, type Page, test } from '@playwright/test'
import { body, map, newDocument, openSample, saved, stored, text } from './helpers.ts'

// The sample: 0–4, 7, 8, 11, 12 on Main; 5, 6 on Mara laughs; 9, 10 on Shorter ending.
const view = (page: Page) => page.getByRole('region', { name: 'Comparison' })
const end = (page: Page, which: 'A' | 'B') => page.getByRole('button', { name: new RegExp(`^${which} Version`) })
const marked = async (page: Page) => ({ del: await view(page).locator('del').allTextContents(), ins: await view(page).locator('ins').allTextContents() })
const stop = async (page: Page, version: number, row: number) => {
  const b = (await map(page).boundingBox())!
  return { x: b.x + 28 + version * 60, y: b.y + 34 + row * 42 }
}
const open = async (page: Page) => {
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await expect(view(page)).toBeFocused()
}

test('compares across branches, with both ends picked on the map', async ({ page }) => {
  await openSample(page)
  const before = await stored(page)
  await open(page)
  await expect(end(page, 'A')).toContainText('Version 8') // the bookmark
  await expect(end(page, 'B')).toContainText('Version 12')
  await expect(map(page).locator('[data-tag="A"]')).toBeVisible()
  await expect(map(page).locator('[data-tag="B"]')).toBeVisible()

  const ten = await stop(page, 10, 2)
  await page.mouse.click(ten.x, ten.y)
  await expect(end(page, 'A')).toContainText('Version 10')
  await end(page, 'B').click()
  const seven = await stop(page, 7, 0)
  await page.mouse.click(seven.x, seven.y)
  await expect(end(page, 'B')).toContainText('Version 7')
  expect(await marked(page)).toEqual({ del: ['slowly', 'Then Mara laughed, and the whole evening came loose.¶', '¶', 'We went home barefoot'], ins: ['without a sound', 'The boats turned on their ropes'] })
  await expect(page.getByTestId('changes')).toHaveText('2 changes')

  await page.getByRole('button', { name: 'Swap A and B' }).click()
  expect((await marked(page)).ins).toContain('slowly')

  await page.keyboard.press('Control+z') // writing keys do nothing here
  await page.keyboard.press('Escape')
  await expect(view(page)).toHaveCount(0)
  await expect(body(page)).toBeFocused()
  await expect(map(page)).toHaveAttribute('aria-valuenow', '12')
  expect(await stored(page)).toEqual(before)
  expect(await text(page)).toContain('So I looked.')
})

test('dragging compares as it goes, and Escape puts the end back', async ({ page }) => {
  await openSample(page)
  await open(page)
  const [from, to] = [await stop(page, 8, 0), await stop(page, 3, 0)]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y)
  await expect(end(page, 'A')).toContainText('Version 3')
  await page.keyboard.press('Escape')
  await expect(end(page, 'A')).toContainText('Version 8')
  await page.mouse.up()
  await expect(view(page)).toBeVisible() // Escape ended the drag, not the comparison
  await expect(end(page, 'A')).toContainText('Version 8')
})

test('moves between changes, by words or letters, side by side or inline, all by keyboard', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Alt+c')
  await expect(view(page)).toBeFocused()
  await map(page).focus()
  await page.keyboard.press('Home')
  await expect(end(page, 'A')).toContainText('Version 0')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await expect(end(page, 'A')).toContainText('Version 4')
  const count = page.getByTestId('changes')
  await expect(count).toHaveText('2 changes')
  await page.keyboard.press('Alt+ArrowUp') // backwards from the start: the last one
  await expect(count).toHaveText('2 of 2')
  await page.keyboard.press('Alt+ArrowDown')
  await expect(count).toHaveText('1 of 2')
  await page.keyboard.press('Alt+ArrowDown')
  await expect(count).toHaveText('2 of 2')
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.press('Alt+ArrowUp')
  await expect(count).toHaveText('2 of 2') // round to the last
  await expect(view(page).locator('.this-change').first()).toBeInViewport()

  await page.getByRole('button', { name: 'Inline' }).press('Enter')
  await expect(view(page).getByTestId('row').first().locator('> *')).toHaveCount(1)
  await page.getByRole('button', { name: 'Letters' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Letters' })).toHaveAttribute('aria-pressed', 'true')
})

test('folds unchanged paragraphs and opens them', async ({ page }) => {
  await newDocument(page)
  await page.evaluate(() => navigator.clipboard) // the page is ready
  const long = Array.from({ length: 12 }, (_, i) => `Paragraph ${i}.`).join('\n')
  await body(page).evaluate((el, t) => {
    const data = new DataTransfer()
    data.setData('text/plain', t)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, long)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' More')
  await saved(page)
  await open(page)
  await expect(view(page).getByText('Paragraph 10.')).toHaveCount(2)
  await expect(view(page).getByText('Paragraph 3.')).toHaveCount(0)
  await view(page).getByRole('button', { name: 'Show 10 unchanged paragraphs' }).click()
  await expect(view(page).getByText('Paragraph 3.')).toHaveCount(2)
})

test('equal versions say so, and comparing works in a read-only tab', async ({ page }) => {
  await openSample(page)
  const other = await page.context().newPage()
  await other.goto(page.url())
  await expect(other.getByText('open in another tab')).toBeVisible()
  await open(other)
  await end(other, 'A').click()
  const p = await stop(other, 12, 0)
  await other.mouse.click(p.x, p.y)
  await expect(view(other)).toContainText('These two versions have the same text.')
  await expect(map(other).locator('[data-tag="A, B"]')).toBeVisible()
})

test('a hidden map comes out for comparing, and goes away again', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Alt+m')
  await expect(map(page)).toHaveCount(0)
  await open(page)
  await expect(map(page)).toBeVisible()
  await page.keyboard.press('Alt+m') // can still be hidden by choice
  await expect(map(page)).toHaveCount(0)
  await page.keyboard.press('Alt+m')
  await page.keyboard.press('Alt+m')
  await page.keyboard.press('Escape')
  await expect(map(page)).toHaveCount(0)
})
