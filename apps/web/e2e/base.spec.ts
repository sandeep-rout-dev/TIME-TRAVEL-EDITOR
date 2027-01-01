import { expect, test } from '@playwright/test'

test('the app opens and contacts nobody else', async ({ page, baseURL }) => {
  const outside: string[] = []
  page.on('request', (r) => { if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) outside.push(r.url()) })
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('16px "Geist"'))).toBe(true)
  expect(outside).toEqual([])
})

test('dark unless something else is chosen, and the choice holds from the first paint', async ({ page }) => {
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/app')
  expect(await theme()).toBe('dark')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Like the system' }).click()
  await expect.poll(theme).toBe('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(theme).toBe('dark')
  await page.getByRole('button', { name: 'Arctic Light', exact: true }).click()
  // Stop before the app's own script runs: the first paint must already be light.
  await page.route('**/*.js', (r) => r.abort())
  for (const path of ['/app', '/']) {
    await page.goto(path)
    expect(await theme(), path).toBe('light')
  }
})
