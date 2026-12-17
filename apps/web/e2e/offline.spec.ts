// Each test has its own copy of the built site on its own server, so it can go away or be updated.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page, test as base } from '@playwright/test'
import { serveSite } from '../build/serve.ts'
import { body, text } from './helpers.ts'

interface Site { url: string; down(): Promise<void>; update(): void; /** Changes the app's page only. `slow`: how long it takes to answer. */ edit(marker: string, slow?: number): void }

const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'rootline-'))
    cpSync('dist', dir, { recursive: true })
    const serve = serveSite(dir)
    let delay = 0
    const server: Server = createServer((req, res) => { setTimeout(() => { if (!res.destroyed) serve(req, res) }, req.url!.startsWith('/app') ? delay : 0) })
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
    const { port } = server.address() as AddressInfo
    let builds = 1
    const down = () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()) })
    await use({
      url: `http://127.0.0.1:${port}`,
      down,
      edit(marker, slow = 0) {
        delay = slow
        writeFileSync(join(dir, 'app.html'), readFileSync(join(dir, 'app.html'), 'utf8').replace(/<head>(<meta name="build"[^>]*>)?/, `<head><meta name="build" content="${marker}">`))
      },
      update() {
        builds++
        const sw = readFileSync(join(dir, 'sw.js'), 'utf8')
        const next = sw.replace(/rootline-[a-z0-9]+/, `rootline-build${builds}`)
        expect(next).not.toBe(sw)
        writeFileSync(join(dir, 'sw.js'), next)
        writeFileSync(join(dir, 'app.html'), readFileSync(join(dir, 'app.html'), 'utf8').replace('<head>', `<head><meta name="build" content="${builds}">`))
      },
    })
    if (server.listening) await down()
    rmSync(dir, { recursive: true, force: true })
  },
})
test.use({ serviceWorkers: 'allow' })
test.setTimeout(90_000) // each test copies the site and installs it

const installed = (page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready })
const build = (page: Page) => page.evaluate(() => document.querySelector('meta[name=build]')?.getAttribute('content') ?? '1')
const check = (page: Page) => page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
const notice = (page: Page) => page.getByRole('status').filter({ hasText: 'new version of Rootline' })

test('after one visit to the start page, everything opens without a connection', async ({ page, site }) => {
  await page.goto(site.url)
  await installed(page)
  await site.down()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'Docs' }).click()
  await expect(page.getByRole('heading', { name: 'Architecture' })).toBeVisible()
  await page.getByRole('link', { name: 'Open the app' }).click()
  await page.getByRole('link', { name: 'Harbour, late' }).click()
  await expect(body(page)).toContainText('So I looked.')
  await body(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Offline.')
  await page.waitForTimeout(50)
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  await page.reload()
  await expect(body(page)).toContainText('So I looked. Offline.')
})

test('pages come fresh from the network, and from the store if it is slow', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.reload() // from here on the service worker answers
  site.edit('fresh')
  await page.reload()
  expect(await build(page)).toBe('fresh')
  site.edit('late', 8000)
  const start = Date.now()
  await page.reload()
  expect(await build(page)).toBe('1')
  expect(Date.now() - start).toBeLessThan(6000)
})

test('an update waits for permission, then saves and reloads', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'Harbour, late' }).click()
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  site.update()
  await check(page)
  await expect(notice(page)).toBeVisible()
  expect(await build(page)).toBe('1') // nothing happens by itself
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state)).toBe('installed')
  await body(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Just now.')
  await notice(page).getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => build(page).catch(() => '')).toBe('2')
  await expect(body(page)).toContainText('So I looked. Just now.')
  await expect(notice(page)).toHaveCount(0)
  expect((await page.evaluate(() => caches.keys())).length).toBeLessThanOrEqual(2)
})

test('an update does not reload over writing that cannot be saved', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'Harbour, late' }).click()
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  site.update()
  await check(page)
  await expect(notice(page)).toBeVisible()
  const id = page.url().split('/').pop()!
  // Removing the stored document makes every save fail.
  await page.evaluate((doc) => new Promise<void>((ok) => {
    const open = indexedDB.open('rootline')
    open.onsuccess = () => {
      const tx = open.result.transaction('docs', 'readwrite')
      tx.objectStore('docs').delete(doc)
      tx.oncomplete = () => { open.result.close(); ok() }
    }
  }), id)
  await body(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Unsaved.')
  await notice(page).getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByText('Some writing is not saved yet, so this has to wait.')).toBeVisible()
  expect(await text(page)).toContain('Unsaved.')
  expect(await build(page)).toBe('1')
})

test('another tab keeps working when this one updates, and is told', async ({ page, site, context }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'Harbour, late' }).click()
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  const other = await context.newPage()
  await other.goto(`${site.url}/app`)
  site.update()
  await check(other)
  await notice(other).getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => build(other).catch(() => '')).toBe('2')
  await expect(notice(page)).toBeVisible()
  await body(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Still writing.')
  await page.waitForTimeout(50)
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  expect(await build(page)).toBe('1')
})

test('the site can be installed as an app', async ({ request, site }) => {
  const page = await (await request.get(`${site.url}/app`)).text()
  const manifest = await (await request.get(site.url + page.match(/rel="manifest" href="([^"]+)"/)![1])).json()
  expect(manifest).toMatchObject({ name: 'Rootline', start_url: '/app', display: 'standalone' })
  for (const i of manifest.icons) {
    const r = await request.get(site.url + i.src)
    expect([r.status(), r.headers()['content-type']]).toEqual([200, i.type])
  }
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
})
