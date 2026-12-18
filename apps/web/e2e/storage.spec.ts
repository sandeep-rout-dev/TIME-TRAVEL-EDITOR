// How much space Chrome really uses for a long history. Not a timing, so a busy machine doesn't change it.
// Run alone: `npx playwright test storage --workers=1`. Writes test-results/storage.json.
import { writeFileSync } from 'node:fs'
import { exportHistory, gzip, History } from '@rootline/core'
import { expect, type Page, test } from '@playwright/test'
import { saved } from './helpers.ts'

test.setTimeout(240_000)

/** The same 1 MB document with 7,600 versions as the speed test. */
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

const used = (page: Page) => page.evaluate(async () => {
  const e = await navigator.storage.estimate() as StorageEstimate & { usageDetails?: { indexedDB?: number } }
  return e.usageDetails?.indexedDB ?? e.usage ?? 0
})

test('space used in Chrome for 1 MB and 7,600 versions', async ({ page }) => {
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
  const result = { versions: h.size, characters: h.head.rope.length, storedBytes: after - before, fullCopiesBytes: Array.from({ length: h.size }, (_, v) => h.version(v).rope.length).reduce((a, b) => a + b, 0), downloadBytes: file.length }
  console.log(JSON.stringify(result))
  writeFileSync('test-results/storage.json', JSON.stringify(result, null, 2))
  expect(result.storedBytes).toBeGreaterThan(1_000_000)
})
