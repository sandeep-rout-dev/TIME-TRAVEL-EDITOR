// What a long history costs in Chrome: the space it takes, and how long saving and opening take.
// Run alone, on a quiet machine: `npx playwright test storage --workers=1`. Writes test-results/storage.json.
import { writeFileSync } from 'node:fs'
import { exportHistory, gzip } from '@rootline/core'
import { expect, type Page, test } from '@playwright/test'
import { bigHistory } from './big.ts'
import { saved } from './helpers.ts'

test.setTimeout(240_000)

const used = (page: Page) => page.evaluate(async () => {
  const e = await navigator.storage.estimate() as StorageEstimate & { usageDetails?: { indexedDB?: number } }
  return e.usageDetails?.indexedDB ?? e.usage ?? 0
})

type Call = { op: string; ms: number }
/** Notes how long the storage worker takes to answer each request. */
const timeRequests = (page: Page) => page.addInitScript(() => {
  const calls: Call[] = ((window as unknown as { calls: Call[] }).calls = [])
  const Real = Worker
  window.Worker = class extends Real {
    asked = new Map<number, { op: string; at: number }>()
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      this.addEventListener('message', ({ data }) => {
        const ask = this.asked.get(data.n)
        if (ask && 'ok' in data) calls.push({ op: ask.op, ms: performance.now() - ask.at })
      })
    }
    override postMessage(m: { n: number; op: string }) {
      this.asked.set(m.n, { op: m.op, at: performance.now() })
      super.postMessage(m)
    }
  }
})
const spread = (xs: number[]) => {
  const s = xs.map((x) => +x.toFixed(1)).sort((a, b) => a - b)
  return { median: s[s.length >> 1], least: s[0], most: s.at(-1), times: s.length }
}

test('space, saving and opening in Chrome for 1 MB and 7,600 versions', async ({ page }) => {
  await timeRequests(page)
  const h = bigHistory()
  const file = await gzip(exportHistory(h, 'Big'))
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible()
  await page.waitForTimeout(1000)
  const before = await used(page)
  await page.getByLabel('Import a file').setInputFiles({ name: 'Big.rootline', mimeType: '', buffer: Buffer.from(file) })
  await expect(page.getByTestId('save')).toHaveText('Saved on this device', { timeout: 200_000 })
  await saved(page)
  await page.waitForTimeout(3000) // past the clean-up after opening
  const after = await used(page)

  // Saving: one word at a time, each saved before the next.
  const writes = () => page.evaluate(() => (window as unknown as { calls: Call[] }).calls.filter((c) => c.op === 'write').map((c) => c.ms))
  const earlier = (await writes()).length
  await page.getByLabel('Document text').focus()
  for (let i = 0; i < 25; i++) {
    await page.keyboard.type('tide ')
    await expect.poll(async () => (await writes()).length).toBeGreaterThan(earlier + i)
    await saved(page)
  }
  const saving = spread((await writes()).slice(earlier))

  // Opening: the whole page from nothing, five times.
  const opening: { text: number; ready: number }[] = []
  for (let i = 0; i < 5; i++) {
    await page.reload({ waitUntil: 'commit' })
    opening.push(await page.evaluate(() => new Promise<{ text: number; ready: number }>((ok) => {
      let text = 0
      const look = () => {
        if (!text && document.querySelector('.cm-line')?.textContent?.includes('quick')) text = performance.now()
        if (text && document.querySelector('[data-testid=save]')?.textContent?.startsWith('Saved')) ok({ text, ready: performance.now() })
        else requestAnimationFrame(look)
      }
      look()
    })))
    await page.waitForTimeout(3000)
  }
  const result = { savingMs: saving, textReadableMs: spread(opening.map((o) => o.text)), readyMs: spread(opening.map((o) => o.ready)), versions: h.size, characters: h.head.rope.length, storedBytes: after - before, fullCopiesBytes: Array.from({ length: h.size }, (_, v) => h.version(v).rope.length).reduce((a, b) => a + b, 0), downloadBytes: file.length }
  console.log(JSON.stringify(result))
  writeFileSync('test-results/storage.json', JSON.stringify(result, null, 2))
  expect(saving.times).toBeGreaterThanOrEqual(25)
  expect(result.storedBytes).toBeGreaterThan(1_000_000)
})
