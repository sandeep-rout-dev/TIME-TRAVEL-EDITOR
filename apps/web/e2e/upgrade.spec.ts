// Documents written by Rootline 1.0, in a real browser's database.
import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { saved } from './helpers.ts'

const old = JSON.parse(readFileSync(new URL('../../../packages/core/test/fixtures/rootline-1.0.json', import.meta.url), 'utf8')) as {
  docs: object[]; nodes: object[]; versions: object[]; expected: { id: string; head: number; texts: string[] }
}

/** Writes the database as version 1 did. Keeps the connection open, as an old tab would, if `hold` is set. */
async function writeOld(page: Page, hold = false) {
  await page.goto('/robots.txt') // the same site, without the app
  await page.evaluate(({ data, hold }) => new Promise<void>((ok, fail) => {
    const req = indexedDB.open('rootline', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('docs', { keyPath: 'id' })
      req.result.createObjectStore('nodes', { keyPath: ['doc', 'id'] })
      req.result.createObjectStore('versions', { keyPath: ['doc', 'id'] })
      req.result.createObjectStore('quarantine', { autoIncrement: true }).createIndex('doc', 'doc')
    }
    req.onerror = () => fail(req.error)
    req.onsuccess = () => {
      const tx = req.result.transaction(['docs', 'nodes', 'versions'], 'readwrite')
      for (const s of ['docs', 'nodes', 'versions'] as const) for (const r of data[s]) tx.objectStore(s).put(r)
      tx.oncomplete = () => {
        if (hold) (window as unknown as { held: IDBDatabase }).held = req.result
        else req.result.close()
        ok()
      }
    }
  }), { data: old, hold })
}

test('old documents are still there after the database is upgraded', async ({ page }) => {
  await writeOld(page)
  await page.goto(`/app/${old.expected.id}`)
  await expect(page.locator('.cm-content')).toContainText(old.expected.texts[old.expected.head]!.split('\n')[0]!)
  await expect(page.getByRole('tab', { name: 'Letter- draft-2.txt' })).toBeVisible()
  await expect(page.locator('footer')).toContainText(`${old.expected.texts.length - 1} steps`)
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' More.')
  await saved(page)
  await page.reload()
  await expect(page.locator('.cm-content')).toContainText('More.')
  const db = await page.evaluate(async () => (await indexedDB.databases()).find((d) => d.name === 'rootline')?.version)
  expect(db).toBe(3)
})

test('an old tab that is still open is named as the reason, and its documents are safe', async ({ page, context }) => {
  await writeOld(page, true)
  const second = await context.newPage()
  await second.goto('/app')
  await expect(second.getByText(/open in another tab/)).toBeVisible()
  await page.close()
  await second.reload()
  await expect(second.getByText('Letter: draft/2')).toBeVisible()
})
