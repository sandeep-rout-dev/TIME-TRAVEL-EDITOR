// Problems an independent review found before the first release of TTE. Each of these failed before its fix.
import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { code, newProject, openSample, saved } from './helpers.ts'

const right = (page: Page) => page.getByLabel('Right editor')
const left = (page: Page) => page.getByLabel('Left editor')
const shown = (pane: ReturnType<typeof left>) => pane.locator('.cm-content').evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n'))
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })

/** main.js in both editors, but behind another file on the right. */
async function twoEditors(page: Page, text: string) {
  await newProject(page, text)
  await page.keyboard.press('Control+Backslash')
  await expect(right(page)).toBeVisible()
  await page.getByRole('button', { name: 'New file' }).click()
  await page.getByLabel('Path of the new file').fill('b.js')
  await page.keyboard.press('Enter')
  await expect(right(page).getByRole('tab', { name: 'b.js' })).toHaveAttribute('aria-selected', 'true')
  await left(page).locator('.cm-content').click()
  await page.keyboard.press('Control+End')
}

test('typing after an undo is saved, also when the file waits behind another in the second editor', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await twoEditors(page, 'const a = 1')
  await page.keyboard.type(' + 22 + 333')
  for (let i = 0; i < 12 && (await shown(left(page))) !== 'const a = 1'; i++) await page.keyboard.press('Control+z')
  await page.keyboard.type('// keep me')
  await saved(page)
  expect(await shown(left(page))).toBe('const a = 1// keep me')
  await right(page).getByRole('tab', { name: 'main.js' }).click()
  await expect.poll(() => shown(right(page))).toBe('const a = 1// keep me')
  expect(errors).toEqual([])
  await page.reload()
  await page.getByRole('tab', { name: 'main.js' }).first().click()
  await expect(code(page)).toContainText('// keep me')
})

test('both editors agree after an undo that keeps the length', async ({ page }) => {
  await twoEditors(page, 'const a = 1')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('2')
  await saved(page)
  for (let i = 0; i < 4 && (await shown(left(page))) !== 'const a = 1'; i++) await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('//')
  await right(page).getByRole('tab', { name: 'main.js' }).click()
  await expect.poll(() => shown(right(page))).toBe('//const a = 1')
  await right(page).locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('!')
  await expect.poll(() => shown(left(page))).toBe('//const a = 1!')
})

test('“Undo” in a message takes back what the message is about', async ({ page }) => {
  await openSample(page)
  await row(page, 'README.md').focus()
  await page.keyboard.press('Delete')
  await expect(row(page, 'README.md')).toHaveCount(0)
  await code(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('// hi')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(row(page, 'README.md')).toBeVisible()
  await expect(code(page)).toContainText('// hi')
})

test('the focus stays in the file list after renaming and deleting', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').focus()
  await page.keyboard.press('F2')
  await page.getByLabel('New path of src/queue.js').fill('src/line.js')
  await page.keyboard.press('Enter')
  await expect(row(page, 'line.js')).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(row(page, 'line.js')).toHaveCount(0)
  await expect(row(page, 'README.md')).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(row(page, 'index.js')).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('Delete') // the folder, with the last file in it
  await expect(page.getByRole('button', { name: 'New file' })).toBeFocused()
})

test('a file with other line endings leaves as it came', async ({ page }) => {
  await page.goto('/app')
  await expect(page.getByRole('link', { name: 'job-queue' })).toBeVisible()
  const bytes = Buffer.from('\ufeff@echo off\r\necho hi\r\n')
  await page.getByLabel('Import files').setInputFiles({ name: 'run.bat', mimeType: 'text/plain', buffer: bytes })
  await expect(code(page)).toContainText('@echo off')
  await expect(page.locator('footer')).toContainText('CRLF')
  await page.getByRole('button', { name: 'More' }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Download this file' }).click()])
  expect(readFileSync(await d.path())).toEqual(bytes)
})

test('closing the last tab right after typing complains about nothing', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  await newProject(page)
  await page.keyboard.type('con')
  await page.keyboard.press('Alt+w')
  await page.waitForTimeout(600)
  expect(errors).toEqual([])
})

const SEEDS = process.env.SEEDS ? process.env.SEEDS.split(',').map(Number) : [1, 2, 3, 4]
for (const seed of SEEDS) {
  test(`random work in two editors: what is on screen is what is saved (${seed})`, async ({ page }) => {
    test.setTimeout(90_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    let state = seed * 7919
    const rand = (n: number) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return Math.floor((state / 2 ** 32) * n) }
    await twoEditors(page, 'let one = 1')
    const done: string[] = []
    // Layers are drawn over the same text. They must never change it, or stop it from being saved.
    const over = ['', 'Word ages', 'Heatmap', 'Deleted lines'][seed % 4]!
    if (over) {
      await page.getByRole('button', { name: 'Layers over the code' }).click()
      await page.getByRole('menuitem', { name: over }).click()
    }
    for (let i = 0; i < 45; i++) {
      const pane = rand(2) ? left(page) : right(page)
      const what = rand(12)
      if (!(await right(page).count())) { await page.keyboard.press('Control+Backslash'); continue }
      if (what < 5) {
        if (!(await pane.locator('.cm-content').isVisible())) continue // its file is not there at this moment
        await pane.locator('.cm-content').click()
        await page.keyboard.press(rand(2) ? 'Control+End' : 'Control+Home')
        await page.keyboard.type(['a', 'bc ', 'x = 1;', ' // y'][rand(4)]!)
      } else if (what < 8) for (let n = rand(4); n >= 0; n--) await page.keyboard.press('Control+z')
      else if (what === 8) await page.keyboard.press('Control+Shift+z')
      else if (what === 9) await pane.getByRole('tab').nth(rand(await pane.getByRole('tab').count())).click()
      else if (what === 10) await row(page, rand(2) ? 'main.js' : 'b.js').click({ timeout: 1000 }).catch(() => {})
      else {
        await page.keyboard.press('Alt+,')
        const past = page.getByRole('group', { name: 'The past' })
        if (await past.count()) await past.getByRole('button', { name: rand(2) ? 'Restore' : 'Branch from here' }).click()
      }
      done.push(`${what}`)
    }
    await page.keyboard.press('Escape')
    await saved(page)
    const files: Record<string, string> = {}
    for (const name of ['main.js', 'b.js']) {
      if (!(await row(page, name).count())) continue
      const seen: string[] = []
      for (const pane of (await right(page).count()) ? [left(page), right(page)] : [page.getByLabel('Editor', { exact: true })]) {
        await pane.locator('.cm-content:visible, .blank').first().click()
        // Which editor a file opens in is where the last click was.
        await row(page, name).click()
        await expect(pane.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')
        seen.push(await shown(pane))
      }
      expect(new Set(seen).size, `${name} differs: ${JSON.stringify(seen)} after ${done.join(' ')}`).toBe(1)
      files[name] = seen[0]!
    }
    await saved(page)
    await page.reload()
    for (const [name, want] of Object.entries(files)) {
      await row(page, name).click()
      await expect.poll(() => page.locator('.pane.focused .cm-content').evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n')), name).toBe(want)
    }
    expect(errors).toEqual([])
  })
}
