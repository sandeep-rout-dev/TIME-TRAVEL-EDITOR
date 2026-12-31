// TTE, stage 3: projects, files, tabs, two editors, search, import and download.
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { gunzipSync } from 'node:zlib'
import { expect, type Page, test } from '@playwright/test'

const save = (page: Page) => page.getByTestId('save')
const saved = async (page: Page) => {
  await page.waitForTimeout(50)
  await expect(save(page)).toHaveText('Saved on this device')
}
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const open = (page: Page) => page.getByRole('tablist', { name: 'Open files' }).getByRole('tab')
const tabs = (page: Page) => open(page).allTextContents()
const editor = (page: Page, i = 0) => page.locator('.cm-content').nth(i)
const code = (page: Page, i = 0) => editor(page, i).evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n'))

async function openSample(page: Page) {
  await page.goto('/app')
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(row(page, 'queue.js')).toBeVisible()
  await expect(editor(page)).toContainText('new Queue()')
}
async function newProject(page: Page, text = '') {
  await page.goto('/app')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await expect(row(page, 'main.js')).toBeVisible()
  await editor(page).click()
  if (text) await page.keyboard.type(text)
}

test('what is written is saved, and the tabs come back', async ({ page }) => {
  await newProject(page, 'let a = 1')
  await page.keyboard.press('Alt+n')
  await page.keyboard.type('lib/b.js')
  await page.keyboard.press('Enter')
  await expect(row(page, 'b.js')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.type('let b = 2')
  await saved(page)
  await page.reload()
  await expect(editor(page)).toContainText('let b = 2')
  expect(await tabs(page)).toEqual(['main.js', 'b.js'])
  await page.getByRole('tab', { name: 'main.js' }).click()
  await expect(editor(page)).toContainText('let a = 1')
})

test('undo and redo step through files, and show the one that changed', async ({ page }) => {
  await openSample(page)
  await row(page, 'README.md').click()
  await expect(editor(page)).toContainText('Job queue')
  await page.keyboard.press('Control+z') // the newest change of the sample is in queue.js
  await expect(page.getByRole('tab', { name: 'queue.js' })).toHaveAttribute('aria-selected', 'true')
  expect(await code(page)).not.toContain('Highest priority first')
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('tab', { name: 'index.js' })).toHaveAttribute('aria-selected', 'true')
  expect(await code(page)).toContain('console.log(jobs.next())')
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('Control+y')
  await expect(page.getByRole('tab', { name: 'queue.js' })).toHaveAttribute('aria-selected', 'true')
  expect(await code(page)).toContain('Highest priority first')
})

test('the same file in two editors stays the same', async ({ page }) => {
  await newProject(page, 'one')
  await page.keyboard.press('Control+Backslash')
  await expect(page.locator('.cm-content')).toHaveCount(2)
  await editor(page, 1).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' two')
  await expect.poll(() => code(page, 0)).toBe('one two')
  await editor(page, 0).click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('zero ')
  await expect.poll(() => code(page, 1)).toBe('zero one two')
  await page.keyboard.press('Control+z')
  expect([await code(page, 0), await code(page, 1)]).toEqual(['one two', 'one two'])
  await page.getByRole('button', { name: 'Close the second editor' }).click()
  await expect(page.locator('.cm-content')).toHaveCount(1)
})

test('a tab that was left keeps its caret, and follows edits made elsewhere', async ({ page }) => {
  await newProject(page, 'abc')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Alt+n')
  await page.keyboard.type('b.js')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'b.js' })).toBeVisible()
  await page.keyboard.press('Control+Backslash')
  await row(page, 'main.js').click() // in the second editor; the first one has it in a tab
  await expect.poll(() => code(page, 1)).toBe('abc')
  await editor(page, 1).click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('>>')
  await page.getByLabel('Left editor').getByRole('tab', { name: 'main.js' }).click()
  await expect.poll(() => code(page, 0)).toBe('>>abc')
  await page.keyboard.type('|')
  await expect.poll(() => code(page, 0)).toBe('>>ab|c')
})

test('files are made, renamed, moved and deleted, and deleting can be undone', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'New file' }).click()
  const field = page.getByLabel('Path of the new file')
  await expect(field).toBeFocused()
  await field.fill('src/queue.js')
  await field.press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: 'src/queue.js already exists.' })).toBeVisible()
  await field.fill('src/style.css')
  await field.press('Enter')
  await expect(row(page, 'style.css')).toBeVisible()
  await expect(page.locator('footer')).toContainText('CSS')

  await row(page, 'style.css').focus()
  await page.keyboard.press('F2')
  const rename = page.getByLabel('New path of src/style.css')
  await expect(rename).toBeFocused()
  await rename.fill('web/look.css')
  await rename.press('Enter')
  await expect(row(page, 'web')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'look.css' })).toBeVisible()

  await row(page, 'src').hover()
  await page.getByRole('button', { name: 'Options for src' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(row(page, 'queue.js')).toHaveCount(0)
  expect(await tabs(page)).toEqual(['look.css'])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'queue.js')).toBeVisible()
  await saved(page)
})

test('the tree works from the keyboard alone', async ({ page }) => {
  await openSample(page)
  await row(page, 'index.js').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(row(page, 'src')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(row(page, 'src')).toHaveAttribute('aria-expanded', 'false')
  await expect(row(page, 'queue.js')).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('End')
  await expect(row(page, 'README.md')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'README.md' })).toHaveAttribute('aria-selected', 'true')
})

test('search in all files goes to the place', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+Shift+f')
  await page.keyboard.type('priority')
  await expect(page.getByRole('status').filter({ hasText: /matches in 2 files/ })).toBeVisible()
  await page.getByRole('button', { name: /higher priority/ }).click()
  await expect(page.getByRole('tab', { name: 'README.md' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('footer')).toContainText('(8 selected)')
})

test('find and replace is one step in the history', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').click()
  await expect(editor(page)).toContainText('#items')
  const before = await code(page)
  await page.keyboard.press('Control+f')
  await page.getByRole('textbox', { name: 'Find' }).fill('items')
  await page.getByRole('textbox', { name: 'Replace' }).fill('jobs')
  await page.getByRole('button', { name: 'Replace all' }).click()
  expect(await code(page)).toBe(before.replaceAll('items', 'jobs'))
  await editor(page).click()
  await page.keyboard.press('Control+z')
  await expect.poll(() => code(page)).toBe(before)
})

test('files and commands are found by name', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('readme')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'README.md' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('split')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-content')).toHaveCount(2)
})

test('files from this device become a project, and it can be downloaded', async ({ page }) => {
  await page.goto('/app')
  await expect(page.getByRole('link', { name: 'job-queue' })).toBeVisible()
  await page.getByLabel('Import files').setInputFiles([
    { name: 'a.js', mimeType: 'text/javascript', buffer: Buffer.from('let a\r\n') },
    { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0xff, 0]) },
  ])
  await expect(page.getByText('“Imported files” was imported. Left out, because it is not text, too large or not part of the source: b.png.')).toBeVisible()
  await page.getByRole('link', { name: 'Imported files' }).click()
  await expect(editor(page)).toContainText('let a')
  const get = async (item: string) => {
    await page.getByRole('button', { name: 'More' }).click()
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()])
    return { name: d.suggestedFilename(), data: readFileSync(await d.path()) }
  }
  const zip = await get('Download the files as a zip')
  expect([zip.name, zip.data.includes('let a\r\n')]).toEqual(['Imported files.zip', true])
  const whole = await get('Download the project with its history')
  expect(JSON.parse(gunzipSync(whole.data).toString())).toMatchObject({ format: 'tte-project', title: 'Imported files' })
  await page.goto('/app')
  await page.getByLabel('Import files').setInputFiles({ name: whole.name, mimeType: 'application/octet-stream', buffer: whole.data })
  await expect(editor(page)).toContainText('let a')
})

test('a second tab may only look, until the first one closes', async ({ page, context }) => {
  await newProject(page, 'mine')
  await saved(page)
  const second = await context.newPage()
  await second.goto(page.url())
  await expect(second.getByText('This project is open in another tab')).toBeVisible()
  await expect(editor(second)).toHaveAttribute('contenteditable', /true|false/)
  await editor(second).click()
  await second.keyboard.type('x')
  expect(await code(second)).toBe('mine')
  await page.goto('/app')
  await second.getByRole('button', { name: 'Edit here' }).click()
  await expect(second.getByText('read-only here')).toHaveCount(0)
  await editor(second).click()
  await second.keyboard.press('Control+End')
  await second.keyboard.type('!')
  expect(await code(second)).toBe('mine!')
})

test('leaving the page with a half-finished merge asks first', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Merge a branch' }).first().click()
  await page.getByLabel('Keep both').check()
  const asked = page.waitForEvent('dialog')
  await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
  const d = await asked
  expect(d.type()).toBe('beforeunload')
  await d.dismiss()
  await expect(page.getByLabel('Keep both')).toBeChecked()
})

test('blocked storage is explained', async ({ page }) => {
  await page.route('**/worker-*.js', async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, body: `IDBFactory.prototype.open = () => { throw new DOMException('denied', 'SecurityError') };${await r.text()}` })
  })
  for (const path of ['/app', '/app/some-project']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'TTE can’t reach its storage' })).toBeVisible()
  }
})

test('a project can be renamed and deleted, and the sample does not come back', async ({ page }) => {
  await openSample(page)
  await page.getByLabel('Project name').fill('Line of jobs')
  await page.getByLabel('Project name').press('Enter')
  await page.goto('/app')
  await page.getByRole('button', { name: 'Options for Line of jobs' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible()
  await page.goto('/app/no-such-project')
  await expect(page.getByRole('heading', { name: 'This project isn’t on this device' })).toBeVisible()
})

test('Tab indents, and Escape then Tab leaves the code', async ({ page }) => {
  await newProject(page, 'x')
  await page.keyboard.press('Home')
  await page.keyboard.press('Tab')
  expect(await code(page)).toBe('  x')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  await expect(editor(page)).not.toBeFocused()
  expect(await code(page)).toBe('  x')
})

test('a tab is closed with its button, the Delete key or a shortcut', async ({ page }) => {
  await openSample(page)
  for (const f of ['queue.js', 'README.md']) await row(page, f).click()
  expect(await tabs(page)).toEqual(['index.js', 'queue.js', 'README.md'])
  await page.getByTitle('Close src/index.js').click()
  await page.getByRole('tab', { name: 'README.md' }).focus()
  await page.keyboard.press('Delete')
  await expect(open(page)).toHaveText(['queue.js'])
  await editor(page).click()
  await page.keyboard.press('Alt+w')
  await expect(page.getByText('No file is open.')).toBeVisible()
})

test('renaming from the menu selects the name without its ending', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').hover()
  await page.getByRole('button', { name: 'Options for queue.js' }).click()
  await page.getByRole('menuitem', { name: 'Rename or move' }).click()
  await expect(page.getByLabel('New path of src/queue.js')).toBeFocused()
  await page.waitForTimeout(80)
  await page.keyboard.type('line')
  await page.keyboard.press('Enter')
  await expect(row(page, 'line.js')).toBeVisible()
})

test('the panel is resized and hidden, and stays so', async ({ page }) => {
  await openSample(page)
  const side = page.getByRole('complementary', { name: 'Files' })
  const width = async () => (await side.boundingBox())!.width
  const before = await width()
  await page.getByRole('separator', { name: 'Width of the side panel' }).press('ArrowRight')
  expect(await width()).toBe(before + 16)
  await page.keyboard.press('Control+b')
  await expect(side).toHaveCount(0)
  await page.reload()
  await expect(editor(page)).toContainText('new Queue()')
  await expect(side).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('files, code and search are one tap away, and nothing is squeezed', async ({ page }) => {
    await page.goto('/app')
    await page.getByRole('link', { name: 'job-queue' }).tap()
    await expect(editor(page)).toContainText('new Queue()')
    const views = page.getByRole('navigation', { name: 'Views' })
    await views.getByRole('button', { name: 'Files' }).tap()
    await row(page, 'queue.js').tap()
    await expect(editor(page)).toContainText('class Queue')
    await expect(row(page, 'queue.js')).toHaveCount(0)
    await views.getByRole('button', { name: 'Search' }).tap()
    await page.getByLabel('Text to find in all files').fill('upload')
    await page.getByRole('button', { name: /upload/ }).tap()
    await expect(editor(page)).toContainText('new Queue()')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})

for (const theme of ['dark', 'light']) {
  test(`no accessibility faults in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('tte:theme', t), theme)
    await page.goto('/app')
    await expect(page.getByRole('link', { name: 'job-queue' })).toBeVisible()
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
    }
    await check('projects')
    await page.getByRole('link', { name: 'job-queue' }).click()
    await expect(page.locator('.hl-key').first()).toBeVisible()
    await check('editor')
    await page.keyboard.press('Control+Backslash')
    await page.keyboard.press('Control+f')
    await check('two editors and find')
    await page.keyboard.press('Control+Shift+f')
    await page.keyboard.type('queue')
    await expect(page.locator('.hit').first()).toBeVisible()
    await check('search')
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.waitForTimeout(200)
    await check('files and commands')
  })
}

test('nothing breaks the policy of the site, and nothing goes to another address', async ({ page }) => {
  const seen: string[] = []
  await page.exposeFunction('stopped', (s: string) => { seen.push(s) })
  await page.addInitScript(() => addEventListener('securitypolicyviolation', (e) => (window as unknown as { stopped(s: string): void }).stopped(e.effectiveDirective)))
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== 'http://127.0.0.1:4173') seen.push(r.url()) })
  page.on('pageerror', (e) => seen.push(String(e)))
  await openSample(page)
  await row(page, 'README.md').click()
  await page.keyboard.press('Control+k')
  await page.keyboard.press('Escape')
  expect(seen).toEqual([])
})

test('the search keeps the letters typed right after the editor was asked for', async ({ page }) => {
  await openSample(page)
  await expect(editor(page)).toBeFocused()
  // Both in one go, so that nothing of the editor's own focus is left to chance.
  await page.getByRole('treeitem', { name: 'queue.js' }).evaluate((el: HTMLElement) => {
    el.click()
    dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))
  })
  await expect(page.getByRole('searchbox')).toBeVisible()
  await page.waitForTimeout(100)
  await expect(page.getByRole('searchbox')).toBeFocused()
})
