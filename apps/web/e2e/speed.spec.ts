import { writeFileSync } from 'node:fs'
import { exportHistory, gzip, History } from '@rootline/core'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { map, saved } from './helpers.ts'

// Run alone: `npx playwright test speed --workers=1`. Other work on the machine shows up in the numbers.
test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

/** 1 MB and 7,600 versions on about 200 lines. */
function bigHistory(): History {
  let t = Date.now() - 7600 * 5000
  const words = 'the quick brown fox jumps over a lazy dog and then it rests under the old oak tree\n'
  const h = new History(words.repeat(Math.ceil(1_000_000 / words.length)).slice(0, 1_000_000), { now: () => (t += 60) })
  let seed = 7
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  let at = 500_000
  while (h.size < 7600) {
    for (const c of 'some more words ') h.insert(at++, c)
    if (random(12) === 0) at = random(h.head.rope.length)
    if (random(13) === 0) h.checkout(random(h.size))
    at = Math.min(at, h.head.rope.length)
  }
  return h
}

/** Lengths in ms of every task on the page's main thread while `act` runs. */
async function tasks(browser: Browser, page: Page, act: () => Promise<void>): Promise<number[]> {
  await browser.startTracing(page, { categories: ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline'] })
  await act()
  const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents as { name: string; pid: number; tid: number; dur?: number; args: { name?: string; data?: { url?: string } } }[]
  const mains = new Set(events.filter((e) => e.name === 'thread_name' && e.args.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`))
  return events.filter((e) => e.name === 'RunTask' && mains.has(`${e.pid}:${e.tid}`)).map((e) => (e.dur ?? 0) / 1000).sort((a, b) => b - a)
}

test('a 1 MB document with 7,600 versions stays quick', async ({ page, browser }) => {
  const h = bigHistory()
  const results: Record<string, unknown> = { versions: h.size, lines: h.lines().length, characters: h.head.rope.length }
  await page.goto('/app')
  await page.getByLabel('Import a file').setInputFiles({ name: 'Big.rootline', mimeType: '', buffer: Buffer.from(await gzip(exportHistory(h, 'Big'))) })
  await expect(page.getByTestId('save')).toHaveText('Saved on this device', { timeout: 90_000 })
  const url = page.url()

  const report = (name: string, all: number[]) => {
    results[name] = { longest: all.slice(0, 5).map((n) => +n.toFixed(1)), over16: all.filter((n) => n > 16).length, over50: all.filter((n) => n > 50).length }
  }
  await page.goto('/app')
  await expect(page.getByRole('link', { name: 'Big' })).toBeVisible()
  report('opening', await tasks(browser, page, async () => {
    const times = await page.getByRole('link', { name: 'Big' }).evaluate((link: HTMLElement) => new Promise<{ text: number; ready: number }>((ok) => {
      const start = performance.now()
      let text = 0
      const look = () => {
        if (!text && document.querySelector('.cm-line')?.textContent?.includes('quick')) text = performance.now() - start
        if (document.querySelector('[data-testid=save]')?.textContent?.startsWith('Saved')) ok({ text, ready: performance.now() - start })
        else requestAnimationFrame(look)
      }
      link.click()
      look()
    }))
    results['text visible after ms'] = Math.round(times.text)
    results['ready after ms'] = Math.round(times.ready)
    await page.waitForTimeout(300)
  }))
  expect(page.url()).toBe(url)

  await page.waitForTimeout(6000) // past the clean-up that follows opening
  report('typing', await tasks(browser, page, async () => {
    await page.keyboard.type('the tide came in slowly and we watched it from the wall ', { delay: 40 })
  }))
  await saved(page)

  // The map scrolls to the current row, so aim at what is on screen now.
  const shown = async () => Number(await map(page).getAttribute('aria-valuenow'))
  const seen = new Set<number>()
  const current = (await map(page).locator('circle[r="11"]').boundingBox())!
  const row = current.y + current.height / 2
  const b = (await map(page).boundingBox())!
  report('dragging', await tasks(browser, page, async () => {
    await page.mouse.move(b.x + b.width - 40, row)
    await page.mouse.down()
    for (let i = 0; i < 90; i++) {
      await page.mouse.move(b.x + b.width - 40 - i * 8, row)
      await page.waitForTimeout(16)
      if (i % 10 === 0) seen.add(await shown())
    }
    await page.mouse.up()
  }))

  expect(seen.size).toBeGreaterThan(4) // the drag really travelled

  // The same again with every word coloured, and then with a search open as well.
  const typeAndDrag = async (name: string) => {
    await page.getByRole('slider', { name: 'History' }).focus()
    await page.keyboard.press('End')
    await page.getByLabel('Document text').focus()
    await page.waitForTimeout(1500)
    report(`typing, ${name}`, await tasks(browser, page, async () => {
      await page.keyboard.type('the tide came in slowly and we watched it from the wall ', { delay: 40 })
      await page.waitForTimeout(400) // a search catches up after a short rest
    }))
    await saved(page)
    const dot = (await map(page).locator('circle[r="11"]').boundingBox())!
    const y = dot.y + dot.height / 2
    const travelled = new Set<number>()
    report(`dragging, ${name}`, await tasks(browser, page, async () => {
      const x = dot.x + dot.width / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      for (let i = 0; i < 60; i++) {
        await page.mouse.move(x - i * 8, y)
        await page.waitForTimeout(16)
        if (i % 10 === 0) travelled.add(await shown())
      }
      await page.keyboard.press('Escape')
      await page.mouse.up()
    }))
    expect(travelled.size).toBeGreaterThan(3)
  }
  await page.keyboard.press('Alt+b')
  await expect(page.getByTestId('word')).toBeVisible()
  await typeAndDrag('word ages on')
  await page.keyboard.press('Control+Shift+f')
  report('a first search', await tasks(browser, page, async () => {
    await page.keyboard.type('more words')
    await expect(page.getByText(/In \d+ of \d+ versions/)).toBeVisible()
  }))
  await typeAndDrag('word ages and a search on')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+b')

  await page.keyboard.press('Alt+c')
  await expect(page.getByTestId('changes')).toBeVisible()
  await page.getByRole('slider', { name: 'History' }).focus()
  report('comparing neighbours', await tasks(browser, page, async () => {
    for (let i = 0; i < 15; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(60) }
  }))
  report('comparing distant versions', await tasks(browser, page, async () => {
    for (const k of ['Home', 'End', 'Home', 'End']) { await page.keyboard.press(k); await page.waitForTimeout(400) }
  }))
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Show the whole history' }).click()
  const jumps = new Set<number>()
  report('distant jumps', await tasks(browser, page, async () => {
    for (const x of [0.1, 0.9, 0.3, 0.7, 0.05, 0.6]) {
      await page.mouse.click(b.x + b.width * x, row)
      await page.waitForTimeout(250)
      jumps.add(await shown())
    }
  }))
  expect(jumps.size).toBeGreaterThan(3)
  console.log(JSON.stringify(results, null, 1))
  writeFileSync('test-results/speed.json', JSON.stringify(results, null, 2))
})
