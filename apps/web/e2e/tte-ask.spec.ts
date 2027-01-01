// TTE, stage 7: asking about the history, and the themes.
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { code as editor, openSample, timeline } from './helpers.ts'

const panel = (page: Page) => page.getByRole('tabpanel', { name: 'Ask' })
const shown = async (page: Page) => Number(await timeline(page).getAttribute('aria-valuenow'))
async function ask(page: Page, question: string) {
  if (!(await panel(page).isVisible())) await page.getByRole('button', { name: 'Ask about the history' }).click()
  await panel(page).getByRole('textbox').fill(question)
  await panel(page).getByRole('textbox').press('Enter')
}
const faults = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([])
}

test('a question from the brief leads to the moment', async ({ page }) => {
  await openSample(page)
  await ask(page, 'Show me the version before I deleted the sorting function')
  await expect(panel(page).getByRole('status')).toContainText('The moment before: Deleted lines with “sorting”')
  const hits = panel(page).getByRole('listitem')
  await expect(hits).toHaveCount(1)
  await hits.getByRole('button').click()
  expect(await shown(page)).toBe(4)
  await expect(page.getByRole('tab', { name: 'queue.js' })).toHaveAttribute('aria-selected', 'true')
  await expect(editor(page)).toContainText('.sort(')
  await ask(page, 'when did I delete bananas?')
  await expect(panel(page)).toContainText('Nothing in the recorded history fits that.')
  await panel(page).getByRole('button', { name: 'Which files change most?' }).click()
  await expect(hits.first()).toContainText('src/queue.js')
  await ask(page, '?')
  await expect(panel(page)).toContainText('That is not a question I can look up.')
})

test('runs can be asked about', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('region', { name: 'Output' })).toContainText('ended after')
  await ask(page, 'when did it last work?')
  await expect(panel(page).getByRole('listitem')).toHaveCount(1)
  await expect(panel(page)).toContainText('Only moments that were run are known.')
})

test('a theme is used at once, stays, and is there before the page is drawn', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  const themes = page.getByRole('dialog').getByRole('group', { name: 'Theme' })
  await expect(themes.getByRole('button')).toHaveCount(9)
  await themes.getByRole('button', { name: 'Solar Amber' }).click()
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(await background()).toBe('rgb(12, 9, 5)')
  await page.reload()
  await expect(editor(page)).toContainText('new Queue()')
  expect(await background()).toBe('rgb(12, 9, 5)')
  await page.goto('/')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'solar')
  await page.getByRole('button', { name: 'Switch between dark and light' }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch between dark and light' }).click()
  await expect(html).toHaveAttribute('data-theme', 'solar') // and not just any dark one
})

const BACKGROUND: Record<string, string> = { dark: '#08090d', light: '#f5f6fa', space: '#04060d', cyber: '#040a0d', carbon: '#050505', forest: '#060b08', solar: '#0c0905', ocean: '#040a13' }
for (const theme of Object.keys(BACKGROUND)) {
  test(`no accessibility faults with output and questions in ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('tte:theme', t), theme)
    await openSample(page)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg'))).toBe(BACKGROUND[theme])
    await page.keyboard.press('Control+Enter')
    await expect(page.getByRole('region', { name: 'Output' })).toContainText('ended after')
    await ask(page, 'what did I do today')
    await expect(panel(page).getByRole('listitem').first()).toBeVisible()
    await faults(page, 'live')
    await panel(page).getByRole('listitem').nth(3).getByRole('button').click()
    await page.getByRole('button', { name: 'Layers over the code' }).click()
    await page.getByRole('menuitem', { name: 'Word ages' }).click()
    await faults(page, 'past')
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.waitForTimeout(250)
    await faults(page, 'settings')
  })
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } })
  test('running and asking fit', async ({ page }) => {
    await openSample(page)
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    const out = page.getByRole('region', { name: 'Output' })
    await expect(out.locator('.printed pre')).toHaveText(['upload', 'resize'])
    await expect(timeline(page)).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await faults(page, 'output')
    await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: 'History' }).click()
    await page.getByRole('tab', { name: 'Ask' }).click()
    await panel(page).getByRole('button', { name: 'What did I do today?' }).click()
    await expect(panel(page).getByRole('listitem').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await faults(page, 'ask')
  })
})

test('the run button is large enough for a thumb', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 })
  await openSample(page)
  const box = (await page.getByRole('button', { name: 'Run', exact: true }).boundingBox())!
  expect([box.width, box.height]).toEqual([44, 44])
})
