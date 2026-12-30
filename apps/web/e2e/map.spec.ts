import { expect, type Page, test } from '@playwright/test'
import { body, map, openSample, saved, text } from './helpers.ts'

// The sample: 0–4, 7, 8, 11, 12 on Main; 5, 6 on Mara laughs; 9, 10 on Shorter ending.
const PX = 60
const at = async (page: Page, version: number, row: number) => {
  const b = (await map(page).boundingBox())!
  return { x: b.x + 28 + version * PX, y: b.y + 34 + row * 42 }
}
const shown = async (page: Page) => Number(await map(page).getAttribute('aria-valuenow'))
const frame = (page: Page) => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))

test('dragging along a line shows only its versions, nothing moves, and letting go lands', async ({ page }) => {
  await openSample(page)
  const before = [await body(page).locator('..').boundingBox(), await map(page).boundingBox()]
  const seen: number[] = []
  let p = await at(page, 12, 0)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  for (let v = 12; v >= 0; v--) {
    p = await at(page, v, 0)
    await page.mouse.move(p.x, p.y + 6)
    await frame(page)
    // WebKit can need more than two frames here, so wait for a version that is on this line.
    if (![5, 6, 9, 10].includes(v)) await expect.poll(() => shown(page)).toBe(v)
    seen.push(await shown(page))
    expect([await body(page).locator('..').boundingBox(), await map(page).boundingBox()]).toEqual(before)
  }
  expect([...new Set(seen)]).toEqual([12, 11, 8, 7, 4, 3, 2, 1, 0])
  p = await at(page, 4, 0)
  await page.mouse.move(p.x, p.y)
  await page.mouse.up()
  expect(await shown(page)).toBe(4)
  expect(await text(page)).toContain('The boats turned on their ropes.')
  await saved(page)
  await page.reload()
  await saved(page)
  expect(await shown(page)).toBe(4) // landing made it current
})

test('Escape during a drag goes back to where it started', async ({ page }) => {
  await openSample(page)
  const p = await at(page, 6, 1)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await frame(page)
  expect(await shown(page)).toBe(6)
  await page.keyboard.press('Escape')
  expect(await shown(page)).toBe(12)
  await page.mouse.up()
  expect(await shown(page)).toBe(12)
  expect(await text(page)).toContain('So I looked.')
})

test('arrow keys walk the map and say where they are', async ({ page }) => {
  await openSample(page)
  await expect(map(page)).toHaveAttribute('aria-valuetext', 'Version 12, Wrote “So I looked.”, Main')
  await map(page).focus()
  const press = async (k: string) => { await page.keyboard.press(k); return shown(page) }
  expect(await press('ArrowLeft')).toBe(11)
  await expect(map(page)).toHaveAttribute('aria-valuetext', 'Version 11, Merged Mara laughs into Main, Main')
  expect(await press('ArrowDown')).toBe(6)
  expect(await press('ArrowDown')).toBe(9)
  expect(await press('ArrowRight')).toBe(10)
  expect(await press('Home')).toBe(0)
  expect(await press('End')).toBe(12)
})

test('zooming keeps the version under the pointer in place, and the whole history can be shown', async ({ page }) => {
  await openSample(page)
  // Long enough to be wider than the map.
  await page.evaluate(() => (document.querySelector('.cm-content') as HTMLElement).focus())
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' and then we all walked home along the wall in the dark with one torch between us and no shoes on', { delay: 1 })
  await saved(page)
  const size = Number(await map(page).getAttribute('aria-valuemax')) + 1
  expect(size).toBeGreaterThan(30)
  const box = (await map(page).boundingBox())!
  const visible = () => map(page).locator('circle').count()
  const few = await visible()
  expect(few).toBeLessThan(size)
  await page.getByRole('button', { name: 'Show the whole history' }).click()
  expect(await visible()).toBe(size)

  const click = async (x: number) => { await page.mouse.click(x, box.y + 34); return shown(page) }
  const x = box.x + 500
  const under = await click(x)
  await page.mouse.wheel(0, -300)
  await frame(page)
  expect(await visible()).toBeLessThan(size)
  expect(await click(x)).toBe(under)
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await map(page).press('0')
  expect(await visible()).toBe(size)
})

test('resting on a stop tells what happened there without changing the text', async ({ page }) => {
  await openSample(page)
  const p = await at(page, 7, 0)
  await page.mouse.move(p.x, p.y)
  const card = page.getByRole('tooltip').filter({ hasText: 'Version 7' })
  await expect(card).toContainText('Replaced “slowly” with “without a sound”')
  await expect(card.locator('del')).toHaveText('slowly')
  await expect(card.locator('ins')).toHaveText('without a sound')
  await expect(card).toContainText('Main')
  expect(await shown(page)).toBe(12)
  await page.mouse.move(p.x, p.y - 200)
  await expect(card).toHaveCount(0)
})

test('typing while the map is open adds stops and keeps the newest in sight', async ({ page }) => {
  await openSample(page)
  await body(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' a b c d e f g h i j k l m n o', { delay: 1 })
  const n = await shown(page)
  expect(n).toBeGreaterThan(24)
  const b = (await map(page).boundingBox())!
  const c = (await map(page).locator('circle[r="11"]').boundingBox())!
  expect(c.x).toBeGreaterThan(b.x)
  expect(c.x + c.width).toBeLessThanOrEqual(b.x + b.width)
})
