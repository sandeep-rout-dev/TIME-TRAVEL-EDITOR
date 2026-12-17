import { expect, type Page, test } from '@playwright/test'
import { body, map, openSample, saved, text } from './helpers.ts'

const nodes = (page: Page, status = '') => page.locator(`[data-node]${status && `[data-status="${status}"]`}`)
const figure = async (page: Page, name: string) => (await page.getByTestId('figures').locator('div', { hasText: name }).locator('dd').first().innerText()).replace(/,/g, '')

test('shows the open document’s own figures and trees, from the palette', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('under the hood')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/under-the-hood\?doc=/)
  await expect(page.getByRole('combobox', { name: 'Document' })).toHaveText('Harbour, late')
  await expect(page.getByTestId('figures')).toHaveAttribute('aria-busy', 'false')
  expect(await figure(page, 'Versions')).toBe('13')
  expect(Number(await figure(page, 'Nodes stored'))).toBeGreaterThan(5)

  // A short text starts magnified, and the page says so.
  await expect(page.getByTestId('view')).toContainText('Magnified')
  const fresh = await nodes(page, 'fresh').count()
  const shared = await nodes(page, 'shared').count()
  expect(Math.min(fresh, shared)).toBeGreaterThan(1)
  await expect(page.getByTestId('sharing')).toContainText(`Version 12 shares ${shared} of its ${shared + fresh} nodes with version 11. ${fresh} are new.`)
  await page.getByRole('button', { name: 'As stored' }).click()
  await expect(page.getByTestId('view')).toContainText('real nodes, in pieces of up to 256')
  expect(await nodes(page).count()).toBeLessThan(fresh + shared)

  await page.getByRole('button', { name: 'Measure' }).click()
  await expect(page.getByTestId('figures')).toContainText(/\d(\.\d)? (KB|bytes)/)
})

test('versions are picked on the map, and nodes with the arrow keys', async ({ page }) => {
  await openSample(page)
  await page.goto('/under-the-hood')
  await map(page).focus()
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft')
  await expect(page.getByTestId('sharing')).toContainText('Version 8 shares')
  await expect(page.getByTestId('sharing')).toContainText('with version 7.')
  await page.getByRole('button', { name: /^A Version/ }).click()
  await map(page).focus()
  await page.keyboard.press('Home')
  await expect(page.getByTestId('sharing')).toContainText('with version 0.')
  await page.getByRole('button', { name: 'Follow the one before' }).click()
  await expect(page.getByTestId('sharing')).toContainText('with version 7.')

  await page.locator('[data-node][tabindex="0"]').focus()
  await page.keyboard.press('Home')
  await expect(page.getByTestId('node')).toContainText('A branch')
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown')
  await expect(page.getByTestId('node')).toContainText('A piece of text')
  await expect(page.getByTestId('node')).toContainText('The tide')
})

test('reads a document that is open elsewhere without taking it over, and sees its changes', async ({ page }) => {
  await openSample(page)
  const id = page.url().split('/').pop()!
  const hood = await page.context().newPage()
  await hood.goto(`/under-the-hood?doc=${id}`)
  await expect(hood.getByTestId('figures')).toHaveAttribute('aria-busy', 'false')
  const before = Number(await figure(hood, 'Nodes stored'))
  await body(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Still here.')
  await saved(page)
  expect(await text(page)).toContain('Still here.')
  await hood.reload()
  await expect(hood.getByTestId('figures')).toHaveAttribute('aria-busy', 'false')
  expect(Number(await figure(hood, 'Versions'))).toBeGreaterThan(13)
  expect(Number(await figure(hood, 'Nodes stored'))).toBeGreaterThan(before)
})

test('with no documents it shows the sample', async ({ page }) => {
  await page.goto('/under-the-hood')
  await expect(page.getByText('trees of the sample text')).toBeVisible()
  await expect(page.getByRole('combobox')).toHaveCount(0)
  expect(await nodes(page).count()).toBeGreaterThan(5)
})

test('a long document draws a limited tree, and folds open', async ({ page }) => {
  await page.goto('/app')
  await page.getByLabel('Import a file').setInputFiles({ name: 'Long.txt', mimeType: 'text/plain', buffer: Buffer.from('Lorem ipsum dolor sit amet. '.repeat(20_000)) })
  await saved(page)
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('New ')
  await saved(page)
  await page.goto('/under-the-hood')
  await expect(page.getByText('too long to magnify')).toBeVisible()
  const count = await nodes(page).count()
  expect(count).toBeGreaterThan(20)
  expect(count).toBeLessThanOrEqual(60)
  await page.getByRole('button', { name: /nodes, folded, in both/ }).first().click()
  expect(await nodes(page).count()).toBeGreaterThan(count)
})
