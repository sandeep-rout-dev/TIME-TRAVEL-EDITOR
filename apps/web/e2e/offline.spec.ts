// Each test has its own copy of the built site on its own server, so it can go away or be updated.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page, test as base } from '@playwright/test'
import { serveSite } from '../build/serve.ts'
import { code, text } from './helpers.ts'

interface Site { url: string; down(): Promise<void>; update(): void; /** Changes the app's page only. `slow`: how long it takes to answer. */ edit(marker: string, slow?: number): void; /** The app's page stops half way for this long. */ stall(ms: number): void; /** Requests for new files fail. */ refuse(yes: boolean): void; /** This many requests for one file are never answered. */ ignore(times: number): void; /** One file trickles in for this many seconds, and another gets no answer until then. */ crawl(seconds: number): void; /** The first answer for one file stops half way for good. */ choke(): void; /** The app's script gets a new name, and is not answered the first time. */ rename(): void; add(file: string): void; asked: string[] }

const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'rootline-'))
    cpSync('dist', dir, { recursive: true })
    const serve = serveSite(dir)
    let delay = 0
    let pause = 0
    let refusing = false
    let ignoring = 0
    let crawling = 0
    let choking = false
    let hanging = ''
    const asked: string[] = []
    const server: Server = createServer((req, res) => {
      // Like hosts with clean addresses: files of pages are not served under their own names.
      if (/\.html$/.test(req.url!)) return void res.writeHead(308, { location: req.url!.replace(/(index)?\.html$/, '') }).end()
      asked.push(req.url!)
      if (req.url === hanging) return void (hanging = '')
      if (crawling && req.url === '/icon-512.png') {
        const data = readFileSync(join(dir, 'icon-512.png'))
        const part = Math.ceil(data.length / crawling)
        res.writeHead(200, { 'content-type': 'image/png' })
        for (let i = 0; i < crawling; i++) setTimeout(() => { if (!res.destroyed) res.write(data.subarray(i * part, (i + 1) * part)) }, i * 1000)
        return void setTimeout(() => res.end(), crawling * 1000)
      }
      if (crawling && req.url === '/icon-192.png') return void setTimeout(() => { if (!res.destroyed) serve(req, res) }, crawling * 1000)
      if (choking && req.url === '/icon-512.png') {
        choking = false
        res.writeHead(200, { 'content-type': 'image/png' })
        return void res.write(readFileSync(join(dir, 'icon-512.png')).subarray(0, 100))
      }
      if (refusing && req.url === '/icon-512.png') return void res.writeHead(503).end()
      if (ignoring > 0 && req.url === '/icon-512.png') return void ignoring--
      if (pause && req.url!.startsWith('/app')) {
        const page = readFileSync(join(dir, 'app.html'))
        res.writeHead(200, { 'content-type': 'text/html' })
        res.write(page.subarray(0, 200))
        setTimeout(() => { if (!res.destroyed) res.end(page.subarray(200)) }, pause)
        return
      }
      setTimeout(() => { if (!res.destroyed) serve(req, res) }, req.url!.startsWith('/app') ? delay : 0)
    })
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
    const { port } = server.address() as AddressInfo
    let builds = 1
    const down = () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()) })
    await use({
      url: `http://127.0.0.1:${port}`,
      down,
      stall(ms) { pause = ms },
      refuse(yes) { refusing = yes },
      ignore(times) { ignoring = times },
      crawl(seconds) { crawling = seconds },
      choke() { choking = true },
      rename() {
        const html = readFileSync(join(dir, 'app.html'), 'utf8')
        const old = html.match(/assets\/(app-[^"]+)\.js/)![1]!
        cpSync(join(dir, `assets/${old}.js`), join(dir, `assets/${old}-renamed.js`))
        writeFileSync(join(dir, 'app.html'), html.replaceAll(`${old}.js`, `${old}-renamed.js`))
        hanging = `/assets/${old}-renamed.js`
      },
      add(file) { writeFileSync(join(dir, file), '') },
      asked,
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
const notice = (page: Page) => page.getByRole('status').filter({ hasText: 'new version of TTE' })

test('after one visit to the start page, everything opens without a connection', async ({ page, site }) => {
  await page.goto(site.url)
  await installed(page)
  await site.down()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'Docs' }).click()
  await expect(page.getByRole('heading', { name: 'Architecture' })).toBeVisible()
  await page.getByRole('link', { name: 'Launch editor' }).click()
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(code(page)).toContainText('new Queue()')
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(' Offline.')
  await page.waitForTimeout(50)
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  await page.reload()
  await expect(code(page)).toContainText('} Offline.')
})

test('the editor works without a connection, with the colours of a language it has not used before', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await site.down()
  await page.reload()
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(page.locator('.hl-key').first()).toBeVisible()
  await page.keyboard.press('Alt+n')
  await page.keyboard.type('tool.py')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'tool.py' })).toBeVisible()
  await page.keyboard.type('def offline')
  await expect(page.locator('.hl-key', { hasText: 'def' })).toBeVisible()
  await page.waitForTimeout(50)
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  await page.reload()
  await expect(page.locator('.cm-content')).toContainText('def offline')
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

test('a request that is never answered does not cost the offline copy', async ({ page, site }) => {
  site.ignore(1)
  await page.goto(`${site.url}/app`)
  await installed(page)
  await site.down()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible()
})

test('a file that stops half way is asked for again', async ({ page, site }) => {
  site.choke()
  await page.goto(`${site.url}/app`)
  await installed(page)
  expect(site.asked.filter((u) => u === '/icon-512.png')).toHaveLength(2)
})

test('on a slow line, files wait their turn instead of starting again', async ({ page, site }) => {
  site.crawl(20)
  await page.goto(`${site.url}/app`)
  await installed(page)
  for (const f of ['/icon-512.png', '/icon-192.png']) expect(site.asked.filter((u) => u === f), f).toHaveLength(1)
})

test('after an update, a new file that hangs does not leave the page empty', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.reload()
  site.rename()
  await page.goto(`${site.url}/app`)
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible({ timeout: 20_000 })
  expect(site.asked.filter((u) => u.includes('-renamed'))).toHaveLength(2)
})

test('a file that is missing now is asked for again later', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.reload()
  const ask = () => page.evaluate(() => fetch('/assets/later-1.js').then((r) => r.status))
  expect(await ask()).toBe(404)
  site.add('assets/later-1.js')
  expect(await ask()).toBe(200)
})

test('a first visit is not taken for an update', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.waitForTimeout(1500)
  await expect(notice(page)).toHaveCount(0)
})

test('an update waits for permission, then saves and reloads', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  site.update()
  await check(page)
  await expect(notice(page)).toBeVisible()
  expect(await build(page)).toBe('1') // nothing happens by itself
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state)).toBe('installed')
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(' Just now.')
  await notice(page).getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => build(page).catch(() => '')).toBe('2')
  await expect(code(page)).toContainText('} Just now.')
  await expect(notice(page)).toHaveCount(0)
  expect((await page.evaluate(() => caches.keys())).length).toBeLessThanOrEqual(2)
})

test('an update does not reload over writing that cannot be saved', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  site.update()
  await check(page)
  await expect(notice(page)).toBeVisible()
  const id = page.url().split('/').pop()!
  // Removing the stored document makes every save fail.
  await page.evaluate((doc) => new Promise<void>((ok) => {
    const open = indexedDB.open('rootline')
    open.onsuccess = () => {
      const tx = open.result.transaction('projects', 'readwrite')
      tx.objectStore('projects').delete(doc)
      tx.oncomplete = () => { open.result.close(); ok() }
    }
  }), id)
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(' Unsaved.')
  await notice(page).getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByText('Some work is not saved yet, so this has to wait.')).toBeVisible()
  expect(await text(page)).toContain('Unsaved.')
  expect(await build(page)).toBe('1')
})

test('another tab keeps working when this one updates, and is told', async ({ page, site, context }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  const other = await context.newPage()
  await other.goto(`${site.url}/app`)
  site.update()
  await check(other)
  await notice(other).getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => build(other).catch(() => '')).toBe('2')
  await expect(notice(page)).toBeVisible()
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(' Still writing.')
  await page.waitForTimeout(50)
  await expect(page.getByTestId('save')).toHaveText('Saved on this device')
  expect(await build(page)).toBe('1')
})

test('the site can be installed as an app', async ({ request, site }) => {
  const page = await (await request.get(`${site.url}/app`)).text()
  const manifest = await (await request.get(site.url + page.match(/rel="manifest" href="([^"]+)"/)![1])).json()
  expect(manifest).toMatchObject({ name: 'TTE, Time-Travel Editor', start_url: '/app', display: 'standalone' })
  for (const i of manifest.icons) {
    const r = await request.get(site.url + i.src)
    expect([r.status(), r.headers()['content-type']]).toEqual([200, i.type])
  }
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
})

test('a page that stops half way is replaced by the stored one', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.reload()
  site.stall(6000)
  await page.reload({ waitUntil: 'commit' })
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible({ timeout: 5000 })
})

test('an update does not throw away a half-finished merge', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  await page.getByRole('link', { name: 'job-queue' }).click()
  await page.getByRole('button', { name: 'Merge a branch' }).first().click()
  await page.getByLabel('Keep both').check()
  site.update()
  await check(page)
  await notice(page).getByRole('button', { name: 'Reload' }).click()
  await expect(notice(page)).toContainText('Finish or cancel the merge first.')
  await expect(page.getByLabel('Keep both')).toBeChecked()
})

test('“Later” is about one update, not all of them', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  site.update()
  await check(page)
  await notice(page).getByRole('button', { name: 'Later' }).click()
  await expect(notice(page)).toHaveCount(0)
  site.update()
  await check(page)
  await expect(notice(page)).toBeVisible()
})

test('an update that fails to download leaves nothing behind', async ({ page, site }) => {
  await page.goto(`${site.url}/app`)
  await installed(page)
  const before = await page.evaluate(() => caches.keys())
  site.refuse(true)
  site.update()
  await check(page).catch(() => {})
  await page.waitForTimeout(6000) // past the last try
  expect(await page.evaluate(() => caches.keys())).toEqual(before)
  await expect(notice(page)).toHaveCount(0)
})
