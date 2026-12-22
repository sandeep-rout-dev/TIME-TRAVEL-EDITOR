import { expect, type Page, test } from '@playwright/test'

const DRAFTS = ['A text editor with history.', 'A text editor that remembers.', 'Nothing you write is lost.', 'Every draft is still here.']
const shown = (page: Page) => page.getByTestId('headline')
const slider = (page: Page) => page.getByRole('slider', { name: 'Drafts of this headline' })

test('the headline goes back through its drafts by itself, once', async ({ page }) => {
  await page.goto('/')
  await expect(shown(page)).toHaveText(DRAFTS[3]!)
  for (const i of [2, 1, 0, 3]) await expect(shown(page)).toHaveText(DRAFTS[i]!)
  await page.waitForTimeout(1600)
  await expect(shown(page)).toHaveText(DRAFTS[3]!)
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(DRAFTS[3]!)
})

test('with reduced motion nothing moves by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const seen = new Set<string>()
  for (let i = 0; i < 25; i++) { seen.add(await shown(page).innerText()); await page.waitForTimeout(100) }
  expect([...seen]).toEqual([DRAFTS[3]])
})

test('pointing, dragging, keys and touch all travel, and stop the automatic run', async ({ page, browser }) => {
  await page.goto('/')
  const b = (await slider(page).boundingBox())!
  const x = (i: number) => b.x + b.width * [0.04, 0.29, 0.54, 0.79][i]!
  await page.mouse.move(x(1), b.y + b.height / 2)
  await expect(shown(page)).toHaveText(DRAFTS[1]!)
  await page.waitForTimeout(2500)
  await expect(shown(page)).toHaveText(DRAFTS[1]!)
  await page.mouse.down()
  await page.mouse.move(x(0), b.y - 60)
  await expect(shown(page)).toHaveText(DRAFTS[0]!)
  await page.mouse.up()
  await slider(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect(shown(page)).toHaveText(DRAFTS[1]!)
  await page.keyboard.press('End')
  await expect(slider(page)).toHaveAttribute('aria-valuetext', `Now: ${DRAFTS[3]}`)

  const phone = await (await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } })).newPage()
  await phone.goto('/')
  const t = (await slider(phone).boundingBox())!
  await phone.touchscreen.tap(t.x + t.width * 0.54, t.y + t.height / 2)
  await expect(shown(phone)).toHaveText(DRAFTS[2]!)
})

test('nothing below the headline moves when the draft changes', async ({ page }) => {
  // Between these widths the drafts need different numbers of lines.
  for (const width of [320, 360, 440, 520, 600, 680, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    await slider(page).focus()
    const tops = new Set<number>()
    for (const k of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight']) {
      await page.keyboard.press(k)
      tops.add((await page.getByRole('link', { name: 'Start writing' }).first().boundingBox())!.y)
    }
    expect(tops.size).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

const demo = (page: Page) => page.getByRole('region', { name: 'Live editor' })
const databases = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))

test('the live editor arrives when it is near, without moving the page, and really works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1280, height: 500 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.cm-content')).toHaveCount(0)
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  await demo(page).scrollIntoViewIfNeeded()
  const body = page.getByLabel('Document text')
  await expect(body).toContainText('So I looked.')
  expect(await height()).toBe(before)
  await expect(body).not.toBeFocused() // it must not pull a reader in

  const history = page.getByRole('slider', { name: 'History' })
  await expect(history).toHaveAttribute('aria-valuemax', '12')
  await history.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await expect(body).not.toContainText('So I looked.')
  await body.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Once')
  await expect(history).toHaveAttribute('aria-valuemax', '14')
  await expect(history).toHaveAttribute('aria-valuetext', /Branch 4/)
  await page.keyboard.press('Control+z')
  await expect(body).not.toContainText('Once')
  await page.keyboard.press('Control+Shift+z')
  await expect(body).toContainText('Once')
  expect(await databases(page)).toEqual([]) // nothing is stored until asked

  await page.getByRole('button', { name: 'Keep this' }).click()
  await expect(page).toHaveURL(/\/app\/.+/)
  await expect(page.getByLabel('Document text')).toContainText('Once')
})

test('scrolling over the live map scrolls the page', async ({ page }) => {
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  const map = page.getByRole('slider', { name: 'History' })
  await map.scrollIntoViewIfNeeded()
  const b = (await map.boundingBox())!
  await page.mouse.move(b.x + 200, b.y + 40)
  const from = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(from + 100)
})

test('the diagram, the numbers and the questions', async ({ page }) => {
  await page.goto('/#how')
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeInViewport()
  await expect(page.getByRole('img', { name: /versions 7 and 8/ })).toBeVisible()
  await page.getByRole('button', { name: 'Show again' }).click()
  await expect(page.getByText('31.7 MB')).toBeVisible()
  await expect(page.getByText('(calculated)').first()).toBeVisible()
  await page.getByText('Where is my writing kept?').click()
  await expect(page.getByText('in this browser, on this device')).toBeVisible()
})
