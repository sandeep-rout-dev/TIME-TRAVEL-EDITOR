/** Makes public/share.png, the picture shown with a shared link, from the built start page: npm run share */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { serveSite } from './serve.ts'
import { PICTURE } from './tags.ts'

const server = createServer(serveSite(resolve(import.meta.dirname, '../dist')))
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: PICTURE.width, height: PICTURE.height }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
  await page.locator('[data-entry]').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: resolve(import.meta.dirname, '../public/share.png') })
} finally {
  await browser.close()
  server.close()
}
