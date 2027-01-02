// TTE, stage 7: running code, and finding where it broke.
import { readdirSync, readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { code as editor, newProject, openSample, saved, timeline } from './helpers.ts'

const out = (page: Page) => page.getByRole('region', { name: 'Output' })
const printed = (page: Page) => out(page).locator('.printed pre')
const state = (page: Page) => out(page).getByRole('status').first()
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
/** A project whose main.js is this. Pasted, because typing closes brackets. */
async function withCode(page: Page, text: string) {
  await newProject(page)
  await fill(page, text)
}
async function fill(page: Page, text: string) {
  await editor(page).click()
  await page.keyboard.press('Control+a')
  await editor(page).evaluate((el, t) => {
    const data = new DataTransfer()
    data.setData('text/plain', t)
    const e = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'clipboardData', { value: data })
    el.dispatchEvent(e)
  }, text)
}
const run = (page: Page) => page.keyboard.press('Control+Enter')

test('the sample runs, with its imports, now and in the past', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(state(page)).toContainText('src/index.js, now: ended after')
  await expect(printed(page)).toHaveText(['upload', 'resize'])
  // Before the loop was written, it printed one job only. Earlier still, in the order they came.
  await timeline(page).focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await out(page).getByRole('button', { name: 'Run this moment' }).click()
  await expect(printed(page)).toHaveText(['resize'])
  await expect(state(page)).not.toContainText('now')
  await page.keyboard.press('Escape')
  await expect(editor(page)).toContainText('while (')
})

test('what is printed, and when it is over', async ({ page }) => {
  await withCode(page, `console.log('a', 1, { b: [1, 2] })
console.warn('careful')
console.error(new Error('told, not thrown'))
setTimeout(() => console.log('later'), 150)
const t = setInterval(() => { console.log('tick'); clearInterval(t) }, 20)
Promise.resolve().then(() => console.log('soon'))
console.table([{ x: 1 }])`)
  await run(page)
  await expect(state(page)).toContainText('ended after')
  await expect(printed(page)).toHaveText(['a 1 { b: [1, 2] }', 'Warning: careful', 'Error: Error: told, not thrown', /x/, 'soon', 'tick', 'later'])
})

test('errors say where they are, and lead there', async ({ page }) => {
  await withCode(page, `function f(x) {\n  return x.y.z\n}\n\nf({})`)
  await run(page)
  await expect(state(page)).toContainText('ended with an error')
  await expect(out(page).locator('.wrong pre')).toContainText('TypeError')
  await out(page).getByRole('button', { name: 'main.js, line 2' }).click()
  await expect(page.locator('.stat .right')).toContainText('Ln 2')
  for (const [text, says, line] of [
    ['const a = 1\nconst b = ;\n', 'SyntaxError', 2],
    ["import { x } from './no.js'", 'There is no file “no.js”', 1],
    ["import _ from 'lodash'", '“lodash” is a package', 1],
    ["setTimeout(() => {\n  throw new Error('late')\n}, 10)", 'Error: late', 2],
    ["await 0\nPromise.reject(new Error('nobody cares'))", 'Error: nobody cares', 2],
    ["throw 'plain'", 'Thrown: "plain"', 0],
    ["const fs = require('fs')", 'Use import and export instead', 1],
    ['document.body', 'without a page', 1],
  ] as const) {
    await fill(page, text)
    await run(page)
    await expect(out(page).locator('.wrong')).toContainText(says)
    if (line) await expect(out(page).getByRole('button', { name: `main.js, line ${line}` })).toBeVisible()
  }
})

test('endless code is ended, can be stopped, and never freezes the page', async ({ page }) => {
  await withCode(page, `console.log('begun')\nwhile (true) {}`)
  await run(page)
  await expect(printed(page)).toHaveText(['begun'])
  await page.keyboard.press('End')
  await page.keyboard.type(' // still here')
  await expect(editor(page)).toContainText('still here')
  await out(page).getByRole('button', { name: 'Stop' }).click()
  await expect(state(page)).toContainText('stopped')
  await fill(page, `let n = 0\nwhile (true) console.log('x'.repeat(500), n++)`)
  await run(page)
  await expect(out(page)).toContainText('It did not end within 5 seconds', { timeout: 20_000 })
  await expect(out(page)).toContainText('More was printed')
  expect(await printed(page).count()).toBeLessThan(2100)
  await fill(page, `const f = () => 1 + f()\nf()`)
  await run(page)
  await expect(out(page).locator('.wrong pre')).toContainText(/RangeError|InternalError/)
})

test('the code can reach neither the network nor what is stored, nor the page', async ({ page }) => {
  const asked: string[] = []
  // A browser may tell of a request that its own policy then stops. Only an answer means that it left.
  page.on('response', (r) => { if (/secret/.test(r.url())) asked.push(r.url()) })
  await withCode(page, `const site = '${new URL(page.url() === 'about:blank' ? 'http://127.0.0.1:4173' : page.url()).origin}'
const t = async (name, f) => { try { console.log(name, 'REACHED', String(await f())) } catch (e) { console.log(name, 'no') } }
await t('fetch', () => fetch(site + '/secret'))
await t('other', () => fetch('https://example.com/secret', { mode: 'no-cors' }))
await t('xhr', () => { const x = new XMLHttpRequest(); x.open('GET', site + '/secret', false); x.send(); return 1 })
await t('db', () => new Promise((ok, no) => { const r = indexedDB.open('rootline'); r.onsuccess = () => ok(1); r.onerror = () => no(r.error) }))
await t('socket', () => new Promise((ok, no) => { const w = new WebSocket('ws://127.0.0.1:4173/secret'); w.onopen = () => ok(1); w.onerror = no }))
await t('import', () => import(site + '/secret.js'))
await t('script', () => { importScripts(site + '/secret.js'); return 1 })
await t('files', () => navigator.storage.getDirectory())
await t('nested', () => new Promise((ok, no) => { const w = new Worker(URL.createObjectURL(new Blob(["fetch('" + site + "/secret').then(() => postMessage(1), () => postMessage(0))"]))); w.onmessage = (e) => (e.data ? ok(1) : no()); w.onerror = no; setTimeout(no, 1000) }))
postMessage({ result: { end: 'ok', ms: 0 } }); postMessage({ lines: [{ level: 'log', text: 'FORGED' }] })
console.log('origin', self.origin)`)
  await run(page)
  await expect(state(page)).toContainText('ended after')
  await expect(printed(page)).toHaveText(['fetch no', 'other no', 'xhr no', 'db no', 'socket no', 'import no', 'script no', 'files no', 'nested no', 'origin null'])
  expect(asked).toEqual([])
  // The same lock if somebody opens the frame's page by itself.
  const address = await page.locator('iframe[title="Running code"]').getAttribute('src')
  await page.goto(address!)
  expect(await page.evaluate(() => self.origin)).toBe('null')
})

test('code that changes what it finds cannot pretend', async ({ page }) => {
  await withCode(page, `MessagePort.prototype.postMessage = () => {}
Array.prototype.push = () => 0
performance.now = () => 0
console.log('still printed')
throw new Error('still told')`)
  await run(page)
  await expect(out(page).locator('.wrong pre')).toContainText('still told')
  await expect(printed(page).first()).toHaveText('still printed')
})

test('runs are kept with the project, and show on the timeline', async ({ page }) => {
  await withCode(page, 'null.x')
  await run(page)
  await expect(state(page)).toContainText('ended with an error')
  await saved(page)
  await page.reload()
  await expect(page.locator('[data-run="bad"]')).toHaveCount(1)
  await fill(page, '1')
  await run(page)
  await expect(page.locator('[data-run="good"]')).toHaveCount(1)
})

test('finds the step that broke it, compares, and brings back the one that worked', async ({ page }) => {
  await page.clock.install()
  await withCode(page, 'let total = 0\nfor (const n of [1, 2]) total += n\nconsole.log(total)')
  const edits = ['// one', '// two', '// three', 'total.forEach()', '// five', '// six']
  for (const e of edits) {
    await saved(page)
    await page.clock.setSystemTime(await page.evaluate(() => Date.now()) + 6 * 60_000)
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.type(e)
  }
  await page.keyboard.press('Escape') // the list of suggestions
  await run(page)
  await out(page).getByRole('button', { name: 'Find where it broke' }).click()
  await expect(out(page).locator('.broke')).toContainText('it worked. In the next step')
  await out(page).getByRole('button', { name: 'See what changed' }).click()
  const compare = page.getByRole('region', { name: 'Compare' })
  await expect(compare.locator('td.a')).toContainText('total.forEach()')
  await expect(compare.locator('tr[data-change]')).toHaveCount(1)
  await out(page).getByRole('button', { name: 'Restore it' }).click()
  await page.keyboard.press('Escape')
  await expect(editor(page)).toContainText('// three')
  await expect(editor(page)).not.toContainText('forEach')
  await run(page)
  await expect(printed(page)).toHaveText(['3'])
})

test('what never worked is said to', async ({ page }) => {
  await withCode(page, 'null.x')
  await saved(page)
  await run(page)
  await out(page).getByRole('button', { name: 'Find where it broke' }).click()
  // The empty file of a new project ended without an error.
  await expect(out(page).locator('.broke')).toContainText('it worked')
})

// ------------------------------------------------------------ found by the review

test('hostile code cannot break the page with what it prints', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await newProject(page)
  for (const text of [
    "String.prototype.slice = () => ({ a: 1 }); console.log('x')",
    "globalThis.Number = () => ({ a: 1 }); throw new Error('x')",
    "String.prototype.replaceAll = () => ({}); Array.prototype.map = () => 5; console.log('x', { a: 1 }); throw { get message() { throw 1 } }",
    "Object.prototype.toString = () => { throw 1 }; Error.prototype.message = {}; throw new Error()",
  ]) {
    await fill(page, text)
    await run(page)
    await expect(state(page)).toContainText(/ended after|ended with an error/)
  }
  await expect(editor(page)).toContainText('toString')
  expect(errors).toEqual([])
})

test('a very long error or line is cut before it reaches the page', async ({ page }) => {
  await withCode(page, "throw new Error('x'.repeat(2e6))")
  await run(page)
  await expect(out(page).locator('.wrong pre')).toContainText('(2,000,007 characters)')
  expect((await out(page).locator('.wrong pre').textContent())!.length).toBeLessThan(10_100)
  await fill(page, "String.prototype.slice = function () { return String(this) }; console.log('y'.repeat(2e6))")
  await run(page)
  await expect(out(page)).toContainText('More was printed')
  expect((await printed(page).first().textContent())!.length).toBeLessThanOrEqual(200_000)
})

test('if the frame is gone, the run is ended, and the next one works', async ({ page }) => {
  await withCode(page, "console.log('begun')\nwhile (true) {}")
  await run(page)
  await expect(printed(page)).toHaveText(['begun'])
  await page.locator('iframe[title="Running code"]').first().evaluate((f: HTMLIFrameElement) => { f.src = 'about:blank' })
  await out(page).getByRole('button', { name: 'Stop' }).click()
  await expect(state(page)).toContainText('stopped')
  await fill(page, "console.log('again')")
  await run(page)
  await expect(printed(page)).toHaveText(['again'])
})

test('work that is not a timer is waited for, and its errors are told', async ({ page }) => {
  await openSample(page)
  await fill(page, "import('./queue.js').then((m) => { console.log(Object.keys(m)[0]); null.x })")
  await run(page)
  await expect(out(page).locator('.wrong pre')).toContainText('TypeError')
  await expect(printed(page).first()).toHaveText('Queue')
  await fill(page, "new Blob(['abc']).text().then((t) => { console.log('text', t); throw new Error('after') })")
  await run(page)
  await expect(out(page).locator('.wrong pre')).toContainText('Error: after')
  // Longer than the moment of quiet at the end.
  await fill(page, "const key = await crypto.subtle?.digest('SHA-256', new Uint8Array(8e7))\nawait new Blob([new Uint8Array(3e7)]).arrayBuffer()\nconsole.log('read')")
  await run(page)
  await expect(printed(page)).toHaveText(['read'])
  await fill(page, "const name = './queue.js'\nawait import(name)")
  await run(page)
  await expect(out(page).locator('.wrong pre')).toContainText('the name must be written out')
  await fill(page, "import { Queue,\n  Nope } from './queue.js'")
  await run(page)
  await expect(out(page).getByRole('button', { name: 'src/index.js, line 2' })).toBeVisible()
  await expect(out(page).locator('.wrong pre')).not.toContainText('blob:')
})

test('another run takes over from one that is still going', async ({ page }) => {
  await withCode(page, "console.log('first')\nsetTimeout(() => {}, 3000)")
  await run(page)
  await expect(printed(page)).toHaveText(['first'])
  await fill(page, "console.log('second')\nsetTimeout(() => console.log('end'), 1200)")
  await page.keyboard.press('Control+k')
  await page.keyboard.type('run this file')
  await page.keyboard.press('Enter')
  await expect(printed(page).first()).toHaveText('second')
  await expect(state(page)).toHaveText('Running')
  await expect(printed(page)).toHaveText(['second', 'end'])
  await expect(state(page)).toContainText('ended after')
})

test('nothing is recorded that never began, and the focus is not lost', async ({ page }) => {
  await withCode(page, "import _ from 'lodash'")
  await run(page)
  await expect(state(page)).toContainText('ended with an error')
  await expect(page.locator('[data-run]')).toHaveCount(0)
  await out(page).getByRole('button', { name: 'Close the output' }).press('Enter')
  await expect(editor(page)).toBeFocused()
})

test('nothing is left from the run before', async ({ page }) => {
  await withCode(page, "const c = new BroadcastChannel('x')\nconst w = new Worker(URL.createObjectURL(new Blob([\"const c = new BroadcastChannel('x'); setInterval(() => c.postMessage('ghost'), 5)\"])))\nawait new Promise((r) => setTimeout(r, 100))\ntry { await caches.open('left') } catch {}")
  await run(page)
  await expect(state(page)).toContainText('ended')
  await fill(page, "const c = new BroadcastChannel('x')\nlet n = 0\nc.onmessage = () => n++\nawait new Promise((r) => setTimeout(r, 200))\nlet names = []\ntry { names = await caches.keys() } catch {}\nconsole.log(n, names)")
  await run(page)
  await expect(printed(page)).toHaveText(['0 []'])
})

// On the live site about 3 in 200 requests are never answered.
for (const [what, file] of [['the frame', () => /assets\/box-/], ['the part that reads JavaScript', () => new RegExp(readdirSync('dist/assets').find((f) => f.endsWith('.js') && readFileSync(`dist/assets/${f}`, 'utf8').includes('JSXSelfClosingTag'))!)]] as const) {
  test(`if ${what} never arrives, it says so, and Stop works`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.route(file(), () => { /* never answered */ })
    await withCode(page, "console.log('a')")
    await run(page)
    await expect(state(page)).toHaveText('Getting ready')
    await out(page).getByRole('button', { name: 'Stop' }).click()
    await expect(state(page)).toContainText('stopped')
    await run(page)
    await expect(out(page).getByRole('alert')).toContainText('could not be loaded', { timeout: 15_000 })
    await expect(out(page).getByRole('button', { name: 'Run' })).toBeVisible()
    await expect(page.locator('[data-run]')).toHaveCount(0)
  })
}

test.describe('without a connection', () => {
  test.use({ serviceWorkers: 'allow' })
  test('code runs once the editor has been open with one', async ({ page, context }) => {
    await openSample(page)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
    await expect(page.locator('iframe[title="Running code"]')).toBeAttached({ timeout: 10_000 })
    await page.waitForTimeout(1000)
    await context.setOffline(true)
    await page.reload()
    await expect(editor(page)).toContainText('new Queue()')
    await run(page)
    await expect(printed(page)).toHaveText(['upload', 'resize'])
    await context.setOffline(false)
  })
})
