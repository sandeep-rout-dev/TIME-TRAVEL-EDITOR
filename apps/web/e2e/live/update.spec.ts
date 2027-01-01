// A real deployment while people are writing. Start it just before a push:
//   ROOTLINE_URL=https://… ROOTLINE_UPDATE=1 npm run e2e:live -- update
import { expect, test } from '@playwright/test'
import { code, newProject, saved, text } from '../helpers.ts'

test.skip(!process.env.ROOTLINE_UPDATE, 'needs a deployment on its way')
test.setTimeout(15 * 60_000)

test('writing survives an update, in the tab that switches and in one that does not', async ({ page, context, request }) => {
  const version = async () => (await (await request.get(`/sw.js?${Date.now()}`)).text()).match(/rootline-[0-9a-f]{12}/)![0]
  const old = await version()
  await newProject(page, '// before the update')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  const other = await context.newPage()
  await newProject(other, '// the other tab')
  console.log(`open with ${old}, waiting for the next version`)
  await expect.poll(() => version().catch(() => old), { timeout: 12 * 60_000, intervals: [5000] }).not.toBe(old)

  await page.bringToFront()
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(', and just as it came')
  // After a long rest, the first request can go into a connection that is closed already. Then it is asked again.
  await expect(async () => { await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() }) }).toPass({ timeout: 60_000 })
  const notice = page.getByRole('status').filter({ hasText: 'new version of TTE' })
  await expect(notice).toBeVisible({ timeout: 60_000 })
  await notice.getByRole('button', { name: 'Reload' }).click()
  await expect(notice).toHaveCount(0, { timeout: 60_000 })
  await saved(page)
  expect(await text(page)).toBe('// before the update, and just as it came')
  expect(await page.evaluate(() => caches.keys())).toContain(await version())

  // The other tab still runs the old version. Its files are gone from the host.
  await other.bringToFront()
  await code(other).click()
  await other.keyboard.press('Control+End')
  await other.keyboard.type(' still works')
  await saved(other)
  await other.keyboard.press('Alt+c')
  await expect(other.getByRole('region', { name: 'Compare' })).toBeVisible()
  await other.keyboard.press('Escape')
  await other.reload()
  await saved(other)
  expect(await text(other)).toBe('// the other tab still works')
})
