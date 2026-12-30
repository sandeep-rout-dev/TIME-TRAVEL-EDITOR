import { gzipSync } from 'node:zlib'
import { exportHistory, History } from '@rootline/core'
import { expect, type Page, test } from '@playwright/test'
import { code, newProject, openSample, saved, tamper } from './helpers.ts'

const nodes = (page: Page, status = '') => page.locator(`[data-node]${status && `[data-status="${status}"]`}`)
const figures = (page: Page) => page.getByTestId('figures')
const figure = async (page: Page, name: string) => (await figures(page).locator('div', { hasText: name }).locator('dd').first().innerText()).replace(/,/g, '')
const project = (page: Page) => page.getByRole('combobox', { name: 'Project' })
const file = (page: Page) => page.getByRole('combobox', { name: 'File' })

test('shows the files of the open project, from the palette', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('under the hood')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/under-the-hood\?project=/)
  await file(page).selectOption({ label: 'src/queue.js' })
  await expect(figures(page)).toHaveAttribute('aria-busy', 'false')
  expect(await figure(page, 'Versions')).toBe('8')
  // A short file starts magnified, and the page says so.
  await expect(page.getByTestId('view')).toContainText('Magnified')
  const [fresh, shared] = [await nodes(page, 'fresh').count(), await nodes(page, 'shared').count()]
  expect(Math.min(fresh, shared)).toBeGreaterThan(1)
  await expect(page.getByTestId('sharing')).toContainText(/Version 7 shares \d+ of its \d+ nodes with version \d\. \d+ are new\./)
  await page.getByRole('button', { name: 'Show it as stored' }).click()
  await expect(page.getByTestId('view')).toContainText('real nodes, in pieces of up to 256')
  expect(await nodes(page).count()).toBeLessThan(fresh + shared)
  await page.getByRole('button', { name: 'Measure' }).click()
  await expect(figures(page)).toContainText(/\d(\.\d)? (KB|bytes)/)
})

test('versions are picked with the keyboard, and nodes with the arrow keys', async ({ page }) => {
  await openSample(page)
  await page.goto('/under-the-hood')
  await file(page).selectOption({ label: 'src/queue.js' })
  await page.getByLabel('Version B').focus()
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft')
  await expect(page.getByTestId('sharing')).toContainText('Version 5 shares')
  await page.getByLabel('Version A').focus()
  await page.keyboard.press('Home')
  await expect(page.getByTestId('sharing')).toContainText('with version 0.')
  await page.getByRole('button', { name: 'Follow the one before' }).click()
  await expect(page.getByTestId('sharing')).not.toContainText('with version 0.')
  await page.locator('[data-node][tabindex="0"]').focus()
  await page.keyboard.press('End')
  await expect(page.getByTestId('node')).toContainText('A piece of text')
  await page.keyboard.press('Home')
  await expect(page.getByTestId('node')).toContainText('A branch')
})

test('reads a project that is open elsewhere without taking it over, and sees its changes', async ({ page }) => {
  await newProject(page, 'one')
  const hood = await page.context().newPage()
  await hood.goto(`/under-the-hood?project=${page.url().split('/').pop()}`)
  await expect(figures(hood)).toHaveAttribute('aria-busy', 'false')
  const before = Number(await figure(hood, 'Versions'))
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' two three')
  await saved(page)
  await hood.reload()
  await expect.poll(async () => Number(await figure(hood, 'Versions'))).toBeGreaterThan(before)
})

test('with no projects it shows the sample', async ({ page }) => {
  await page.goto('/under-the-hood')
  await expect(page.getByText('nodes of the sample project')).toBeVisible()
  await expect(project(page)).toHaveCount(0)
  await expect.poll(() => nodes(page).count()).toBeGreaterThan(5)
})

test('a long file draws a limited tree, and folds open', async ({ page }) => {
  await page.goto('/app')
  await expect(page.getByRole('listitem')).toHaveCount(1) // the sample is made first, or it would be the newest
  await page.getByLabel('Import files').setInputFiles({ name: 'Long.txt', mimeType: 'text/plain', buffer: Buffer.from('Lorem ipsum dolor sit amet.\n'.repeat(20_000)) })
  await expect(code(page)).toContainText('Lorem')
  await code(page).click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('New ')
  await saved(page)
  await page.goto('/under-the-hood')
  await expect(page.getByText('too long to magnify')).toBeVisible()
  const count = await nodes(page).count()
  expect(count).toBeGreaterThan(9)
  expect(count).toBeLessThanOrEqual(60)
  await page.getByRole('button', { name: /nodes, folded, in both/ }).first().click()
  expect(await nodes(page).count()).toBeGreaterThan(count)
})

test('a damaged project can be left for another one, and a missing one is not replaced', async ({ page }) => {
  await openSample(page)
  await newProject(page, 'Second')
  const id = page.url().split('/').pop()!
  await page.goto('/app')
  await tamper(page, 'entries', [id, 0], null)
  await page.goto('/under-the-hood')
  await expect(page.getByRole('alert')).toContainText('could not be read')
  await page.goto('/under-the-hood?project=gone')
  await expect(page.getByRole('alert')).toContainText('isn’t on this device')
  await expect(figures(page)).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Project' }).selectOption({ label: 'job-queue' })
  await expect(figures(page)).toBeVisible()
})

test('a short text with a large past is not magnified', async ({ page }) => {
  const h = new History('short', { now: () => 0 })
  h.insert(5, 'word '.repeat(100_000))
  h.delete(5, 500_005)
  await page.goto('/app')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Import files').setInputFiles({ name: 'Past.rootline', mimeType: '', buffer: gzipSync(exportHistory(h, 'Past')) })
  await expect(code(page)).toContainText('short')
  await page.goto('/under-the-hood')
  await expect(page.getByTestId('view')).toContainText('too long to magnify')
})
