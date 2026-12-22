import { expect, type Page, test } from '@playwright/test'
import { body, map, newDocument, openSample, saved, stored, text } from './helpers.ts'

const strip = (page: Page) => page.getByTestId('word')
const point = async (page: Page, word: string) => {
  const r = await body(page).evaluate((el, w) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.textContent!.indexOf(w)
      if (i === -1) continue
      const range = document.createRange()
      range.setStart(n, i)
      range.setEnd(n, i + w.length)
      const b = range.getBoundingClientRect()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    throw new Error(`${w} is not on screen`)
  }, word)
  await page.mouse.move(r.x, r.y)
}

test('colours words, names the one pointed at, and goes to its version', async ({ page }) => {
  await openSample(page)
  const before = [await text(page), await body(page).boundingBox(), await stored(page)]
  await page.getByRole('button', { name: 'Word ages' }).click()
  await expect(body(page).locator('.age-1').first()).toHaveText('So I looked.') // the newest words
  await expect(body(page).locator('[class*=age-]').filter({ hasText: 'Mara laughed' })).toHaveAttribute('style', /--line-2/)
  expect([await text(page), await stored(page)]).toEqual([before[0], before[2]])
  expect((await body(page).boundingBox())!.width).toBe((before[1] as { width: number }).width)

  await point(page, 'radio')
  await expect(strip(page)).toContainText('“radio”')
  await expect(strip(page)).toContainText('Version 8')
  await expect(strip(page)).toContainText('Main')
  await expect(map(page).locator('[data-tag="word"]')).toBeVisible()
  await strip(page).getByRole('button', { name: 'Go to it' }).click()
  await expect(map(page)).toHaveAttribute('aria-valuenow', '8')

  await page.reload() // the switch is remembered
  await saved(page)
  await expect(body(page).locator('[class*=age-]').first()).toBeVisible()
  await page.keyboard.press('Alt+b')
  await expect(body(page).locator('[class*=age-]')).toHaveCount(0)
  await expect(strip(page)).toHaveCount(0)
})

test('the word pointed at stays while the mouse goes to its button at a normal pace', async ({ page }) => {
  await page.clock.install() // so that a busy machine can't turn passing over a word into resting on it
  await openSample(page)
  await page.getByRole('button', { name: 'Word ages' }).click()
  await point(page, 'radio')
  await expect(strip(page)).toContainText('“radio”')
  const from = await body(page).boundingBox()
  const button = (await strip(page).getByRole('button', { name: 'Go to it' }).boundingBox())!
  const [x, y] = [button.x + button.width / 2, button.y + button.height / 2]
  await page.clock.pauseAt(Date.now() + 1000)
  // Over other words on the way, 16 ms a step, then out of the text.
  for (let i = 24; i >= 0; i--) {
    await page.mouse.move(x + ((from!.x + 200 - x) * i) / 24, y + ((from!.y + 60 - y) * i) / 24)
    await page.clock.runFor(16)
  }
  await page.clock.runFor(400)
  await page.clock.resume()
  await expect(strip(page)).toContainText('“radio”')
  await page.mouse.down()
  await page.mouse.up()
  await expect(map(page)).toHaveAttribute('aria-valuenow', '8')
})

test('follows the caret, typing and travelling', async ({ page }) => {
  await newDocument(page)
  await page.keyboard.insertText('first ') // at once: slow typing would count as pauses
  await saved(page)
  await page.keyboard.press('Alt+b')
  await page.waitForTimeout(1100) // a pause starts a new version
  await page.keyboard.insertText('second')
  await expect(strip(page)).toContainText('“second”')
  await expect(strip(page)).toContainText('Version 2')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(strip(page)).toContainText('“first”')
  await expect(strip(page)).toContainText('Version 1')
  await expect(body(page).locator('.age-1')).toHaveText('second')
  await page.keyboard.press('Control+z')
  await expect(body(page).locator('.age-1')).toHaveText('first ')
  await page.keyboard.press('Home')
  await page.keyboard.type('zero ')
  await expect(body(page).locator('.age-1')).toHaveText('zero ')
  await expect(body(page).locator('.age-2, .age-3').first()).toHaveText('first ')
})

test('works together with a search', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Alt+b')
  await page.keyboard.press('Control+Shift+f')
  await page.keyboard.type('looked')
  await expect(body(page).locator('.find')).toHaveText(['looked'])
  await expect(body(page).locator('.age-1').first()).toBeVisible()
})
