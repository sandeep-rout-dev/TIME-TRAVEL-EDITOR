// Problems an independent review found in the time features. Each of these failed before its fix.
import { expect, type Page, test } from '@playwright/test'
import { body, map, newDocument, openSample, saved, text } from './helpers.ts'

const region = (page: Page, name: string) => page.getByRole('region', { name })
const paste = (page: Page, t: string) => body(page).evaluate((el, value) => {
  const data = new DataTransfer()
  data.setData('text/plain', value)
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
}, t)
const search = async (page: Page, query: string) => {
  await page.keyboard.press('Control+Shift+f')
  await page.keyboard.type(query)
}

test('a phrase that comes and goes while typing never breaks the page', async ({ page }) => {
  await newDocument(page, 'caxt')
  await search(page, 'cat')
  await expect(page.getByText('Never in this document')).toBeVisible()
  await body(page).click()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Backspace')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.keyboard.press('Backspace')
  expect(await text(page)).toBe('ct')
  await expect(page.getByText('Never in this document')).toBeVisible()
})

test('a word that changes while it is composed never breaks the page', async ({ page, context }) => {
  await newDocument(page)
  await search(page, 'kam')
  await body(page).click()
  const cdp = await context.newCDPSession(page)
  for (const s of ['k', 'ka', 'kam']) await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length })
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await cdp.send('Input.imeSetComposition', { text: 'कम', selectionStart: 2, selectionEnd: 2 })
  await cdp.send('Input.insertText', { text: 'कम' })
  await expect.poll(() => text(page)).toBe('कम')
})

test('if a screen breaks, the page says so and the writing is kept', async ({ page }) => {
  await newDocument(page, 'precious')
  await page.evaluate(() => { Date.prototype.toLocaleTimeString = () => { throw new Error('made to fail') } })
  await page.keyboard.press('!')
  await expect(page.getByRole('heading', { name: 'Something went wrong on this page' })).toBeVisible()
  await page.getByRole('button', { name: 'Open the document again' }).click()
  await saved(page)
  expect(await text(page)).toBe('precious!')
})

test('my own text in a merge can be undone, and is kept while I look at other choices', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  const choose = (name: string) => page.getByRole('button', { name }).click()
  await choose('Write my own')
  const own = page.getByLabel('Your own text for conflict 1')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('mine')
  await choose('Keep both')
  await choose('Write my own')
  await expect(own).toHaveValue('mine')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('X')
  await page.keyboard.press('Control+z')
  await expect(own).toHaveValue('mine')
})

test('keeping both shows exactly what will be written', async ({ page }) => {
  await newDocument(page)
  await paste(page, 'It was slow today')
  const replaceWord = async (by: string) => {
    await page.keyboard.press('Control+Home')
    for (let i = 0; i < 2; i++) await page.keyboard.press('Control+ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Control+Shift+ArrowRight')
    await page.waitForTimeout(1100)
    await page.keyboard.type(by)
  }
  await replaceWord('late')
  expect(await text(page)).toBe('It was late today')
  await page.keyboard.press('Control+z')
  await replaceWord('quick')
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await page.getByRole('button', { name: 'Keep both' }).click()
  await expect(page.getByTestId('joined')).toHaveText('quicklate')
})

test('Escape in a drag returns to the last version picked, not an earlier one', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  const a = page.getByRole('button', { name: /^A Version/ })
  const b = (await map(page).boundingBox())!
  const stop = (v: number) => [b.x + 28 + v * 60, b.y + 34] as const
  await page.mouse.click(...stop(3))
  await expect(a).toContainText('Version 3')
  await map(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect(a).toContainText('Version 4')
  await page.mouse.move(...stop(4))
  await page.mouse.down()
  await page.mouse.move(...stop(1))
  await expect(a).toContainText('Version 1')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(a).toContainText('Version 4')
})

test('leaving for the document list asks first, and staying puts the focus back', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await page.getByRole('button', { name: 'Keep both' }).click()
  await page.getByRole('button', { name: 'All documents' }).click()
  const ask = page.getByRole('dialog', { name: 'Stop merging?' })
  await ask.getByRole('button', { name: 'Keep merging' }).click()
  await expect(region(page, 'Merge result')).toBeFocused()
  await page.getByRole('button', { name: 'All documents' }).click()
  await ask.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page).toHaveURL(/\/app$/)
})

test('Escape in the title leaves the open mode alone', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByLabel('Document title').click()
  await page.keyboard.type('x')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Document title')).toHaveValue('Harbour, late')
  await expect(region(page, 'Comparison')).toBeVisible()
})

test('the word strip follows the caret even while the mouse rests on the text', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Alt+b')
  const line = (await body(page).locator('.cm-line').first().boundingBox())!
  await page.mouse.move(line.x + 50, line.y + 12)
  await expect(page.getByTestId('word')).toContainText('“tide”')
  await page.mouse.down()
  await page.mouse.up()
  await page.keyboard.press('Control+End')
  await expect(page.getByTestId('word')).toContainText('“looked”')
})

test('a merge with very many changes draws a part at a time, and still reaches every conflict', async ({ page }) => {
  await newDocument(page)
  const lines = (word: string, last: string) => `${Array.from({ length: 900 }, (_, i) => `${i % 2 ? word : 'same'} line ${i}`).join('\n')}\n${last}`
  await paste(page, lines('old', 'end'))
  const whole = async (t: string) => {
    await page.waitForTimeout(1100)
    await page.keyboard.press('Control+a')
    await paste(page, t)
  }
  await whole(lines('old', 'one'))
  await page.keyboard.press('Control+z')
  await whole(lines('new', 'two'))
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Alt+.') // the first branch
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await expect(page.getByText('1 conflict to settle')).toBeVisible()
  expect(await region(page, 'Merge result').locator('del').count()).toBeLessThan(250)
  await page.keyboard.press('Alt+ArrowDown')
  await expect(page.getByRole('region', { name: 'Conflict 1 of 1' })).toBeFocused()
})
