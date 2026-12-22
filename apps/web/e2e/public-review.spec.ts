// Problems an independent review found in the public pages. Each of these failed before its fix.
import { gzipSync } from 'node:zlib'
import { exportHistory, History } from '@rootline/core'
import { expect, type Page, test } from '@playwright/test'
import { damage, map, newDocument, openSample, saved } from './helpers.ts'

const demo = (page: Page) => page.getByRole('region', { name: 'Live editor' })
const headline = (page: Page) => page.getByTestId('headline')

test('if the demo cannot load, the page stays and offers to try again', async ({ page }) => {
  let broken = true
  await page.route('**/DemoLive-*.js', (r) => (broken ? r.fulfill({ status: 404, body: '' }) : r.continue()))
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await expect(demo(page)).toContainText('The live editor could not be loaded.')
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached()
  broken = false
  await demo(page).getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByLabel('Document text')).toContainText('So I looked.')
})

test('“Keep this” clicked twice makes one document', async ({ page }) => {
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
  expect(complaints.filter((c) => !c.includes('Service Worker'))).toEqual([])
})

test('a finger scrolling over the headline’s map leaves the headline alone', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto('/')
  const b = (await page.getByRole('slider', { name: 'Drafts of this headline' }).boundingBox())!
  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const x = b.x + b.width * 0.29
  const y = b.y + 60
  await touch('touchStart', x, y)
  for (let i = 1; i <= 8; i++) await touch('touchMove', x, y - i * 20)
  await touch('touchEnd')
  await expect(headline(page)).toHaveText('Every draft is still here.')
  await page.evaluate(() => scrollTo(0, 0))
  await touch('touchStart', b.x + b.width * 0.79, y)
  for (let i = 1; i <= 8; i++) await touch('touchMove', b.x + b.width * (0.79 - i * 0.0625), y)
  await touch('touchEnd')
  await expect(headline(page)).toHaveText('A text editor that remembers.')
})

test('the demo’s map has room on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await demo(page).scrollIntoViewIfNeeded()
  await expect(map(page)).toBeVisible()
  const room = await map(page).evaluate((el) => el.parentElement!.clientHeight)
  expect(room).toBeGreaterThan(135)
})

test.describe('under the hood', () => {
  const figures = (page: Page) => page.getByTestId('figures')
  const choice = (page: Page) => page.getByRole('combobox', { name: 'Document' })

  test('a damaged document can be left for another one', async ({ page }) => {
    await openSample(page)
    await newDocument(page, 'Second')
    const id = page.url().split('/').pop()!
    await page.goto('/app')
    await damage(page, id, 0)
    await page.goto('/under-the-hood')
    await expect(page.getByRole('alert')).toContainText('could not be read')
    await choice(page).selectOption({ label: 'Harbour, late' })
    await expect(figures(page)).toContainText('13')
  })

  test('a missing document is not replaced by another one', async ({ page }) => {
    await openSample(page)
    await page.goto('/under-the-hood?doc=gone')
    await expect(page.getByRole('alert')).toContainText('isn’t on this device')
    await expect(figures(page)).toHaveCount(0)
    await choice(page).selectOption({ label: 'Harbour, late' })
    await expect(figures(page)).toContainText('13')
  })

  test('a short text with a large past is not magnified', async ({ page }) => {
    const h = new History('short', { now: () => 0 })
    h.insert(5, 'word '.repeat(100_000))
    h.delete(5, 500_005)
    await page.goto('/app')
    await expect(page.getByRole('listitem')).toHaveCount(1) // the sample is made first, or it would be the newest
    await page.getByLabel('Import a file').setInputFiles({ name: 'Past.rootline', mimeType: '', buffer: gzipSync(exportHistory(h, 'Past')) })
    await saved(page)
    await page.goto('/under-the-hood')
    await expect(page.getByTestId('view')).toContainText('too long to magnify')
  })

  test('on a phone the new nodes are in sight at once', async ({ page }) => {
    await openSample(page)
    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto('/under-the-hood')
    const top = page.getByRole('button', { name: /^Top of Version 12\./ })
    await expect(top).toBeAttached()
    const inside = await top.evaluate((el) => {
      const a = el.getBoundingClientRect()
      const b = el.closest('svg')!.parentElement!.getBoundingClientRect()
      return a.left >= b.left && a.right <= b.right
    })
    expect(inside).toBe(true)
  })
})

test('leaving the page with a half-finished merge asks first', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await page.getByRole('button', { name: 'Keep both' }).click()
  const asked = page.waitForEvent('dialog')
  await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
  const d = await asked
  expect(d.type()).toBe('beforeunload')
  await d.dismiss()
  await expect(page.getByRole('button', { name: 'Keep both' })).toHaveAttribute('aria-pressed', 'true')
})
