import { expect, test } from '@playwright/test'

test('the app opens and contacts nobody else', async ({ page, baseURL }) => {
  const outside: string[] = []
  page.on('request', (r) => { if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) outside.push(r.url()) })
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('16px "Overpass Variable"'))).toBe(true)
  expect(outside).toEqual([])
})

test('the theme follows the system until one is chosen', async ({ page }) => {
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/app')
  expect(await theme()).toBe('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(theme).toBe('light')
  await page.evaluate(() => localStorage.setItem('rootline:theme', 'dark'))
  // Stop before the app's own script runs: the first paint must already be dark.
  await page.route('**/*.js', (r) => r.abort())
  await page.reload()
  expect(await theme()).toBe('dark')
})
