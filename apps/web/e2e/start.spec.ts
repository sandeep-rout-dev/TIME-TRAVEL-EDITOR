// A first visit when something the page needs never arrives. About 3 in 200 requests to the live site were never answered.
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const message = (page: Page) => page.getByRole('status').filter({ hasText: 'still loading' })
const started = (page: Page) => page.getByRole('button', { name: 'New project' }).first()

for (const [what, files] of [['the program', '**/assets/app-*.js'], ['one of its parts', '**/assets/react-dom-*.js'], ['the styles', '**/assets/*.css']] as const) {
  test(`if ${what} never arrives, the page says so, and trying again works`, async ({ page }) => {
    let lost = true
    // What was asked for while it was lost stays without an answer.
    await page.route(files, (r) => (lost ? undefined : r.continue()))
    await page.goto('/app', { waitUntil: 'commit' })
    await expect(message(page)).toBeHidden()
    await expect(message(page)).toBeVisible({ timeout: 20_000 })
    // Visible is not enough: WebKit held back the whole drawing while a stylesheet was under way.
    expect(await page.evaluate(() => Promise.race([new Promise((ok) => requestAnimationFrame(() => ok('drawn'))), new Promise((ok) => setTimeout(ok, 3000, 'not drawn'))]))).toBe('drawn')
    const again = page.getByRole('link', { name: 'Try again' })
    await expect(again).toBeInViewport()
    lost = false
    await again.click()
    await expect(started(page)).toBeVisible()
    await expect(message(page)).toHaveCount(0)
  })
}

test('if the program is refused, the address of a project is kept for the next try', async ({ page }) => {
  await page.route('**/assets/app-*.js', (r) => r.abort())
  await page.goto('/app/some-id/studio', { waitUntil: 'commit' })
  await expect(message(page)).toBeVisible({ timeout: 20_000 })
  await page.unroute('**/assets/app-*.js')
  await page.getByRole('link', { name: 'Try again' }).click()
  await expect(page.getByText('This project isn’t on this device')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/app/some-id/studio')
})

test('usually nobody sees it', async ({ page }) => {
  await page.goto('/app')
  await expect(started(page)).toBeVisible()
  await expect(page.getByText('still loading')).toHaveCount(0)
})

for (const theme of ['dark', 'light']) {
  test(`it can be read in ${theme}, also on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.addInitScript((t) => localStorage.setItem('tte:theme', t), theme)
    await page.route('**/assets/app-*.js', () => { /* never answered */ })
    await page.goto('/app', { waitUntil: 'commit' })
    await expect(message(page)).toBeVisible({ timeout: 20_000 })
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html}`)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  })
}
