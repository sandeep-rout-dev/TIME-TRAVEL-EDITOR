// The two entry points: reading pages drawn at build time, and the app.
import { gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'

const READING = ['/', '/docs', '/docs/algorithms', '/docs/benchmarks']

test('reading pages are complete without JavaScript', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage()
  const titles = new Set<string>()
  for (const path of READING) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Launch editor' }).first()).toBeVisible()
    if (path === '/') await expect(page.getByText('const jobs = new Queue()')).toBeAttached()
    expect((await page.getByRole('main').innerText()).length).toBeGreaterThan(100)
    expect(await page.evaluate(() => getComputedStyle(document.body).color)).not.toBe('rgb(0, 0, 0)') // the theme's colours apply
    titles.add(await page.title())
  }
  expect(titles.size).toBe(READING.length)
})

test('the app’s addresses never carry the landing page', async ({ request }) => {
  for (const path of ['/app', '/app/some-id', '/under-the-hood']) {
    const r = await request.get(path)
    expect(r.status()).toBe(200)
    expect(await r.text()).toMatch(/<div id="root">\s*<main class="waiting">/)
  }
})

test('an address that does not exist says so', async ({ page }) => {
  const r = await page.goto('/nowhere')
  expect(r!.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'There is no page here' })).toBeVisible()
  await page.getByRole('link', { name: 'Go to the start page' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('both entries start in the right theme, before any script has loaded', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.route('**/*.js', (r) => r.abort())
  for (const path of ['/', '/app']) {
    await page.goto(path)
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  }
})

test('the start page is there before the editor is asked for, and nothing complains', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ serviceWorkers: 'allow', ...(baseURL && { baseURL }) })).newPage()
  const scripts: string[] = []
  const complaints: string[] = []
  page.on('response', async (r) => { if (r.url().endsWith('.js')) scripts.push(await r.text().catch(() => '')) })
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text()) })
  page.on('pageerror', (e) => complaints.push(e.message))
  await page.setViewportSize({ width: 1280, height: 400 }) // the demo is below the edge
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expect(scripts.length).toBeGreaterThan(0)
  for (const s of scripts) expect(s.includes('cm-content') || s.includes('tte-project')).toBe(false)
  expect(page.workers()).toEqual([])
  expect(complaints).toEqual([])
})

test('the app links back to the start page', async ({ page }) => {
  await page.goto('/app')
  await page.getByRole('link', { name: 'TTE' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.getByRole('link', { name: 'Launch editor' }).first().click()
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible()
})

test('the first load of the start page is small', async ({ page }) => {
  const sizes: Record<string, number> = {}
  const reading: Promise<void>[] = []
  page.on('response', (r) => {
    reading.push(r.body().then((b) => { sizes[new URL(r.url()).pathname] = /\.(woff2|png)$/.test(r.url()) ? b.length : gzipSync(b).length }))
  })
  await page.setViewportSize({ width: 1280, height: 400 }) // without the live editor, which comes by itself when it is in sight
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await Promise.all(reading)
  const total = Object.values(sizes).reduce((a, b) => a + b, 0)
  expect(total, JSON.stringify(sizes)).toBeLessThan(150_000)
  console.log(`first load: ${(total / 1000).toFixed(1)} KB`, JSON.stringify(sizes))
})

test('search engines may read every page, but not the one for unknown addresses', async ({ request }) => {
  const titles = new Set<string>()
  for (const path of ['/', '/docs', '/docs/algorithms', '/docs/benchmarks']) {
    const html = await (await request.get(path)).text()
    expect(html, path).not.toContain('noindex')
    const title = html.match(/<title>([^<]+)</)![1]!
    expect(html, path).toContain(`<meta property="og:title" content="${title}" />`)
    titles.add(title)
  }
  expect(titles.size).toBe(4)
  expect(await (await request.get('/nowhere')).text()).toContain('<meta name="robots" content="noindex" />')
  expect(await (await request.get('/robots.txt')).text()).toMatch(/^User-agent: \*\s+Allow: \/\s*$/)
})
