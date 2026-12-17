// Every screen in both themes: checked for accessibility, and saved to test-results/screens to look at.
import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { damage, map, openSample, saved } from './helpers.ts'

const screens: Record<string, (page: Page) => Promise<void>> = {
  landing: async (page) => { await page.goto('/') },
  'landing-demo': async (page) => {
    await page.goto('/')
    await page.getByRole('region', { name: 'Live editor' }).scrollIntoViewIfNeeded()
    await expect(page.getByLabel('Document text')).toContainText('So I looked.')
  },
  hood: async (page) => {
    await openSample(page)
    await page.goto('/under-the-hood')
    await page.locator('[data-node][data-status="fresh"]').last().hover()
    await expect(page.getByTestId('node')).toContainText('new in B')
  },
  docs: async (page) => { await page.goto('/docs') },
  'docs-algorithms': async (page) => { await page.goto('/docs/algorithms') },
  'docs-benchmarks': async (page) => { await page.goto('/docs/benchmarks') },
  nowhere: async (page) => { await page.goto('/nowhere') },
  documents: async (page) => { await page.goto('/app'); await expect(page.getByRole('listitem')).toHaveCount(1) },
  'documents-empty': async (page) => {
    await page.addInitScript(() => localStorage.setItem('rootline:sample', '1'))
    await page.goto('/app')
    await expect(page.getByText('Nothing here yet')).toBeVisible()
  },
  'documents-delete': async (page) => {
    await page.goto('/app')
    await page.getByRole('button', { name: 'Options for Harbour, late' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
  },
  editor: openSample,
  'editor-past': async (page) => {
    await openSample(page)
    await map(page).focus()
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  },
  'editor-hover': async (page) => {
    await openSample(page)
    const b = (await map(page).boundingBox())!
    await page.mouse.move(b.x + 28 + 7 * 60, b.y + 34)
    await expect(page.getByRole('tooltip').filter({ hasText: 'Version 7' })).toBeVisible()
  },
  compare: async (page) => {
    await openSample(page)
    await page.keyboard.press('Alt+c')
    const b = (await map(page).boundingBox())!
    await page.mouse.click(b.x + 28 + 10 * 60, b.y + 34 + 2 * 42)
    await page.keyboard.press('Alt+ArrowDown')
    await expect(page.getByTestId('changes')).toContainText('1 of')
  },
  search: async (page) => {
    await openSample(page)
    await page.keyboard.press('Control+Shift+f')
    await page.keyboard.type('mara laughed')
    await page.getByRole('listitem').first().getByRole('button').click()
    await expect(page.locator('.cm-content .find-now')).toBeVisible()
  },
  ages: async (page) => {
    await openSample(page)
    await page.keyboard.press('Alt+b')
    await page.keyboard.press('Control+End')
    await expect(page.getByTestId('word')).toContainText('looked')
  },
  merge: async (page) => {
    await openSample(page)
    await page.getByRole('button', { name: 'Merge a branch' }).click()
    await page.getByRole('button', { name: 'Keep both' }).click()
  },
  'merge-own': async (page) => {
    await openSample(page)
    await page.getByRole('button', { name: 'Merge a branch' }).click()
    await page.getByRole('button', { name: 'Write my own' }).click()
  },
  palette: async (page) => { await openSample(page); await page.keyboard.press('Control+k') },
  settings: async (page) => { await openSample(page); await page.getByRole('button', { name: 'Settings' }).click() },
  'download-menu': async (page) => { await openSample(page); await page.getByRole('button', { name: 'Download' }).click() },
  'editor-locked': async (page) => {
    await openSample(page)
    const other = await page.context().newPage()
    await other.goto(page.url())
    await saved(other)
    await page.reload()
    await expect(page.getByText('open in another tab')).toBeVisible()
  },
  'editor-damaged': async (page) => {
    await openSample(page)
    const id = page.url().split('/').pop()!
    await page.goto('/app')
    await damage(page, id, 8)
    await page.goto(`/app/${id}`)
    await expect(page.getByRole('alert')).toBeVisible()
  },
  missing: async (page) => { await page.goto('/app/nothing'); await expect(page.getByRole('heading')).toBeVisible() },
}

for (const theme of ['light', 'dark'] as const) {
  for (const [name, show] of Object.entries(screens)) {
    test(`${name}, ${theme}`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('rootline:theme', t), theme)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await show(page)
      await page.waitForTimeout(200)
      await page.screenshot({ path: `test-results/screens/${name}-${theme}-1280.png`, fullPage: /^(landing|hood|docs.*)$/.test(name) })
      // Floating menus are drawn outside the page's landmarks, which is how Radix is meant to work.
      const { violations } = await new AxeBuilder({ page }).exclude('[data-radix-popper-content-wrapper]').analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
      for (const width of ['landing', 'landing-demo', 'hood', 'docs', 'docs-algorithms', 'docs-benchmarks', 'nowhere', 'documents', 'editor', 'compare', 'search', 'ages', 'merge'].includes(name) ? [768, 390] : [768]) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForTimeout(150)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        await page.screenshot({ path: `test-results/screens/${name}-${theme}-${width}.png`, fullPage: /^(landing|hood|docs.*)$/.test(name) })
      }
    })
  }
}
