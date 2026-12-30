import { expect, type Page, test } from '@playwright/test'
import { headersFor } from '../../build/host.ts'
import { code, newProject, openSample, saved, text } from '../helpers.ts'

test('every page answers, and an unknown address says so', async ({ request, baseURL }) => {
  for (const path of ['/', '/docs', '/docs/algorithms', '/docs/benchmarks', '/app', '/app/some-document', '/under-the-hood']) {
    const r = await request.get(path, { maxRedirects: 0 })
    expect(r.status(), path).toBe(200)
    expect(await r.text(), path).toContain('<div id="root">')
  }
  const lost = await request.get('/nowhere')
  expect(lost.status()).toBe(404)
  expect(await lost.text()).toContain('There is no page here')
  for (const path of ['/docs/', '/docs/index.html']) {
    const r = await request.get(path)
    expect(r.status(), path).toBe(200)
    expect(r.url(), path).toBe(`${baseURL!.replace(/\/$/, '')}/docs`)
  }
})

test('the headers are the ones that were set', async ({ request }) => {
  const script = (await (await request.get('/app')).text()).match(/\/assets\/[^"]+\.js/)![0]
  for (const path of ['/', '/docs', '/app/some-document', '/sw.js', '/nowhere', script]) {
    const headers = (await request.get(path)).headers()
    for (const [name, value] of Object.entries(headersFor(path))) expect(headers[name], `${path} ${name}`).toBe(value)
  }
})

test('a shared link names the page and its picture in full', async ({ request, baseURL }) => {
  const site = baseURL!.replace(/\/$/, '')
  const html = await (await request.get('/docs')).text()
  expect(html).toContain(`<link rel="canonical" href="${site}/docs" />`)
  const picture = html.match(/og:image" content="([^"]+)"/)![1]!
  expect(picture).toBe(`${site}/share.png`)
  const r = await request.get(picture)
  expect([r.status(), r.headers()['content-type']]).toEqual([200, 'image/png'])
})

test('a whole session sends nothing to another site, and nothing is stopped by mistake', async ({ page, baseURL }) => {
  const elsewhere: string[] = []
  const sent: string[] = []
  const stopped: string[] = []
  page.on('request', (r) => {
    if (/^(data|blob):/.test(r.url())) return
    if (new URL(r.url()).origin !== new URL(baseURL!).origin) elsewhere.push(r.url())
    if (r.method() !== 'GET' || r.url().includes('zebra')) sent.push(`${r.method()} ${r.url()}`)
  })
  await page.exposeFunction('stopped', (s: string) => { stopped.push(s) })
  await page.addInitScript(() => addEventListener('securitypolicyviolation', (e) => (window as unknown as { stopped(s: string): void }).stopped(`${e.effectiveDirective} ${e.blockedURI}`)))
  for (const path of ['/', '/docs/benchmarks', '/under-the-hood']) await page.goto(path)
  await newProject(page, '// a zebra crossed')
  await page.keyboard.press('Control+Shift+f')
  await page.keyboard.type('zebra')
  await page.getByRole('button', { name: 'All of time' }).click()
  await expect(page.getByText('Came or went 1 time')).toBeVisible()
  await page.reload()
  await saved(page)
  expect(await text(page)).toBe('// a zebra crossed')
  expect({ elsewhere, sent, stopped }).toEqual({ elsewhere: [], sent: [], stopped: [] })
})

test('a first visit is not taken for an update', async ({ page }) => {
  await page.goto('/app')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForTimeout(1500)
  await expect(page.getByRole('status').filter({ hasText: 'new version of TTE' })).toHaveCount(0)
})

test('after one visit it opens without a connection, and keeps what is written', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.goto('/docs')
  await expect(page.getByRole('heading', { name: 'Architecture' })).toBeVisible()
  await openSample(page)
  await write(page, ' Offline.')
  await page.reload()
  await saved(page)
  expect(await text(page)).toContain('} Offline.')
  await context.setOffline(false)
  await page.reload()
  await saved(page)
  expect(await text(page)).toContain('} Offline.')
})

async function write(page: Page, words: string) {
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(words)
  await saved(page)
}
