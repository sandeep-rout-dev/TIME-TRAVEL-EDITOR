// The start page and its live editor.
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { code, text, timeline } from './helpers.ts'

const demo = (page: Page) => page.getByRole('region', { name: 'Live editor' })
const databases = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))

test('the live editor arrives without moving the page, and really works', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.cm-content')).toHaveCount(0)
  await expect(demo(page)).toContainText('const jobs = new Queue()') // there from the start, as plain text
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  await demo(page).scrollIntoViewIfNeeded()
  await expect(code(page)).toContainText('new Queue()')
  expect(await height()).toBe(before)
  await expect(code(page)).not.toBeFocused() // it must not pull a reader in

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: 'Previous change' }).click()
  await page.getByRole('button', { name: 'Previous change' }).click()
  await expect(page.locator('.cm-gone')).toContainText('get size()')
  await demo(page).getByRole('button', { name: 'Branch from here' }).click()
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('// mine')
  await expect(timeline(page)).toHaveAttribute('aria-valuetext', /^Live/)
  expect(await text(page)).toContain('// mine')
  await page.keyboard.press('Control+z')
  expect(await text(page)).not.toContain('// mine')
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(() => text(page)).toContain('// mine')
  expect(await databases(page)).toEqual([]) // nothing is stored until asked

  await page.getByRole('button', { name: 'Keep this' }).click()
  await expect(page).toHaveURL(/\/app\/.+/)
  await expect(page.getByRole('treeitem', { name: 'queue.js' })).toBeVisible()
  await page.getByRole('treeitem', { name: 'queue.js' }).click()
  await expect(code(page)).toContainText('// mine')
})

test('restoring in the demo can be taken back', async ({ page }) => {
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await expect(code(page)).toContainText('new Queue()')
  await timeline(page).focus()
  await page.keyboard.press('Home')
  await demo(page).getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByRole('navigation', { name: 'Files of the sample' }).getByRole('button')).toHaveCount(1)
  await code(page).click()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('navigation', { name: 'Files of the sample' }).getByRole('button')).toHaveCount(3)
})

test('scrolling over the timeline scrolls the page', async ({ page }) => {
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await expect(timeline(page)).toBeVisible()
  await timeline(page).scrollIntoViewIfNeeded()
  const b = (await timeline(page).boundingBox())!
  await page.mouse.move(b.x + 200, b.y + 40)
  const from = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(from + 100)
})

test('if the demo cannot load, the page stays and offers to try again', async ({ page }) => {
  let broken = true
  await page.route('**/DemoLive-*.js', (r) => (broken ? r.fulfill({ status: 404, body: '' }) : r.continue()))
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await expect(demo(page)).toContainText('The live editor could not be loaded.')
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached()
  broken = false
  await demo(page).getByRole('button', { name: 'Try again' }).click()
  await expect(code(page)).toContainText('new Queue()')
})

test('“Keep this” clicked twice makes one project', async ({ page }) => {
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Keep this' }).dblclick()
  await expect(page).toHaveURL(/\/app\/.+/)
  await page.goto('/app')
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

test('every spelling of an address shows the same page', async ({ page }) => {
  const complaints: string[] = []
  page.on('pageerror', (e) => complaints.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') complaints.push(m.text()) })
  for (const path of ['/index.html', '/docs/index.html', '/docs//', '/%64ocs']) {
    await page.goto(path)
    await page.waitForTimeout(200)
    await expect(page.getByText('There is no page here')).toHaveCount(0)
  }
  expect(complaints.filter((c) => !c.includes('Service Worker') && !c.includes('status=2152398850')) /* Firefox: stopped, because the page was left */).toEqual([])
})

test('the numbers and the questions', async ({ page }) => {
  await page.goto('/#how')
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeInViewport()
  await expect(page.getByText('32.0 MB')).toBeVisible()
  await page.getByText('Where is my code kept?').click()
  await expect(page.getByText('In this browser, on this device.')).toBeVisible()
})

test('a finger scrolls the page over the timeline, and drags it sideways', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chrome can be sent real touches')
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await expect(timeline(page)).toBeVisible()
  await timeline(page).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  let b = (await timeline(page).boundingBox())!
  await touch('touchStart', b.x + 200, b.y + 42)
  for (let i = 1; i <= 8; i++) await touch('touchMove', b.x + 200 - i * 14, b.y + 42)
  await touch('touchEnd')
  await expect(timeline(page)).toHaveAttribute('aria-valuetext', /^(?!Live)/)
  await demo(page).getByRole('button', { name: 'Back to live' }).tap()
  b = (await timeline(page).boundingBox())!
  const from = await page.evaluate(() => scrollY)
  await touch('touchStart', b.x + 200, b.y + 42)
  for (let i = 1; i <= 10; i++) await touch('touchMove', b.x + 200, b.y + 42 - i * 20)
  await touch('touchEnd')
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(from + 60)
})

for (const theme of ['dark', 'light']) for (const width of [1280, 360]) {
  test(`the start page, ${theme}, ${width} px wide: accessible, and nothing sticks out`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('tte:theme', t), theme)
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await demo(page).scrollIntoViewIfNeeded()
    await expect(page.locator('.hl-key').first()).toBeVisible()
    await page.getByRole('button', { name: 'Previous change' }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
  })
}
