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
  for (const width of [360, 768, 1280]) {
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
