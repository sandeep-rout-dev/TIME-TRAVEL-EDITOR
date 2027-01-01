// TTE, stage 6: layers over the code, and the Studio.
import AxeBuilder from '@axe-core/playwright'
import { exportProject, gzip, Project } from '@rootline/core'
import { expect, type Page, test } from '@playwright/test'
import { code as editor, newProject, saved, text } from './helpers.ts'

/** Imports a project with 2,000 points, each a change of its own, and returns its id. */
async function longHistory(page: Page): Promise<string> {
  let now = Date.UTC(2026, 0, 1)
  const p = new Project([['a.js', Array.from({ length: 400 }, (_, i) => `const v${i} = ${i}`).join('\n')]], { now: () => now })
  for (let i = 0; i < 2000; i++) {
    now += 6 * 60_000
    p.edit(0, [{ from: (i * 97) % 5000, to: (i * 97) % 5000, text: `x${i} ` }])
    p.seal()
  }
  await page.getByLabel('Import files').setInputFiles({ name: 'long.tte', mimeType: 'application/octet-stream', buffer: Buffer.from(await gzip(exportProject(p, 'long'))) })
  await expect(page).toHaveURL(/\/app\/[\w-]+$/)
  await expect(editor(page)).toContainText('x1999')
  return page.url().split('/').at(-1)!
}

const line = (page: Page) => page.getByRole('slider', { name: 'Timeline' })
const shown = async (page: Page) => Number(await line(page).getAttribute('aria-valuenow'))
const row = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
const ghost = (page: Page) => page.locator('.cm-ghost')
async function openSample(page: Page) {
  await page.goto('/app')
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(editor(page)).toContainText('new Queue()')
  await expect(page.locator('[data-entry="11"]')).toBeVisible()
}
async function layer(page: Page, name: string) {
  await page.getByRole('button', { name: 'Layers over the code' }).click()
  await page.getByRole('menuitem', { name }).click()
}
const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'Studio' }).getByRole('button', { name })
async function studio(page: Page, name = 'Replay') {
  await page.getByRole('button', { name: 'Studio', exact: true }).click()
  await view(page, name).click()
}

test('word ages: a word says when it was written, and leads there', async ({ page }) => {
  await openSample(page)
  await layer(page, 'Word ages')
  await expect(page.locator('.cm-line .age-4').first()).toBeVisible()
  await expect(page.locator('.cm-line .age-0').first()).toContainText('import')
  await expect(page.locator('.hl-str', { hasText: 'resize' })).toBeVisible() // before that, the word has no element of its own
  await page.locator('.hl-str', { hasText: 'resize' }).click()
  const bar = page.getByRole('group', { name: 'Word ages' })
  await expect(bar).toContainText('resize written')
  await bar.getByRole('button', { name: 'Go there' }).click()
  expect(await shown(page)).toBe(1) // where index.js was made
  await page.keyboard.press('Escape')
  // What is typed now is the newest, at once.
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('fresh')
  await expect(page.locator('.cm-line .age-4', { hasText: 'fresh' })).toBeVisible()
  await expect(bar).toContainText('fresh written')
})

test('the heatmap counts how often a line was rewritten, and can look at a part of the time', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').click()
  await layer(page, 'Heatmap')
  const bar = page.getByRole('group', { name: 'Heatmap' })
  await expect(bar.getByRole('status')).toContainText('3 lines rewritten')
  await expect(page.locator('.cm-line.heat-4')).toContainText('.shift()?.item')
  await expect(page.locator('.cm-heats')).toContainText('2×')
  await bar.getByRole('combobox').selectOption('Last hour') // 10:44 and later, if it is 11:20
  await expect(bar.getByRole('status')).toContainText('1 line rewritten')
  await editor(page).getByText('#items = []').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' // jobs')
  await expect(bar.getByRole('status')).toContainText('2 lines rewritten')
  await bar.getByRole('button', { name: 'Close this layer' }).click()
  await expect(page.locator('[class*=heat-]')).toHaveCount(0)
})

test('deleted lines are shown where they were, and come back as one step', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').click()
  const before = await text(page)
  await layer(page, 'Deleted lines')
  await expect(ghost(page)).toHaveCount(1)
  await expect(ghost(page)).toContainText('get size() {')
  await ghost(page).getByRole('button', { name: 'Bring back' }).click()
  await expect(ghost(page)).toHaveCount(0)
  expect(await text(page)).toContain('  get size() {\n    return this.#items.length\n  }\n  next() {')
  await expect(editor(page)).toBeFocused()
  await saved(page)
  await page.keyboard.press('Control+z')
  expect(await text(page)).toBe(before)
  await expect(ghost(page)).toHaveCount(1)
  await ghost(page).getByRole('button', { name: 'Go there' }).click()
  expect(await shown(page)).toBe(9)
  await expect(page.locator('.cm-gone')).toContainText('get size()') // told once, by the marks of that moment
  await expect(ghost(page)).toHaveCount(0)
  // In the past there is nothing to bring back into.
  await line(page).press('ArrowRight') // a change to the other file
  await row(page, 'queue.js').click()
  await expect(ghost(page)).toHaveCount(1)
  await expect(ghost(page).getByRole('button', { name: 'Bring back' })).toHaveCount(0)
})

test('lines deleted at the very end come back there', async ({ page }) => {
  await page.clock.install()
  await openSample(page)
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('lastwords()')
  await saved(page)
  await page.clock.setSystemTime(Date.now() + 5 * 60_000) // later, so that it is a point of its own
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  const before = await text(page)
  await saved(page)
  await layer(page, 'Deleted lines')
  await expect(ghost(page).last()).toContainText('lastwords()')
  await ghost(page).last().getByRole('button', { name: 'Bring back' }).click()
  expect((await text(page)).trimEnd()).toBe(`${before}\nlastwords()`)
})

test('the Studio keeps the moment, the tabs and the caret, on the way in and out', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').click()
  await editor(page).getByText('next() {').click()
  await page.keyboard.press('End')
  const place = await page.locator('.stat .right').textContent()
  await page.keyboard.press('Alt+s')
  await expect(page).toHaveURL(/\/studio$/)
  await expect(page).toHaveTitle('job-queue · Studio · TTE')
  await expect(page.getByRole('navigation', { name: 'Tools' })).toHaveCount(0)
  await page.getByRole('complementary', { name: 'Moments' }).getByRole('button', { name: /In order/ }).click()
  expect(await shown(page)).toBe(2)
  await expect(page.locator('.cm-hand')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/app\/[\w-]+$/)
  expect(await shown(page)).toBe(2)
  await page.keyboard.press('Escape')
  expect(await shown(page)).toBe(11)
  await expect(page.locator('.stat .right')).toHaveText(place!)
  await page.goBack()
  await expect(view(page, 'Replay')).toBeVisible()
})

test('replay goes through the files, and stops where it is told', async ({ page }) => {
  await openSample(page)
  await studio(page)
  await line(page).focus()
  await page.keyboard.press('Home')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'index.js' })).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => shown(page), { intervals: [50] }).toBeGreaterThan(1)
  await expect(page.getByRole('tab', { name: 'queue.js' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape') // first stops the replay
  const at = await shown(page)
  await page.waitForTimeout(900)
  expect(await shown(page)).toBe(at)
  await expect(page).toHaveURL(/studio/)
})

test('branches: the graph, going to a moment, and working from there', async ({ page }) => {
  await openSample(page)
  await studio(page, 'Branches')
  const graph = page.getByRole('region', { name: 'Branches' })
  await expect(graph.getByRole('listitem')).toHaveCount(12)
  await expect(graph.getByRole('listitem').first()).toContainText('you are here')
  await graph.getByRole('button', { name: /heap/ }).click()
  expect(await shown(page)).toBe(7)
  await graph.getByRole('button', { name: 'Work on this branch' }).click()
  await expect(graph.getByRole('listitem').filter({ hasText: 'you are here' })).toContainText('heap')
  await graph.getByRole('listitem').first().getByRole('button').first().click()
  await graph.getByRole('button', { name: 'Compare with now' }).click()
  await expect(page.getByRole('region', { name: 'Compare' })).toBeVisible()
  await expect(page).toHaveURL(/\/app\/[\w-]+$/)
})

test('Code DNA: one file over time, which stays while the timeline moves', async ({ page }) => {
  await openSample(page)
  await studio(page, 'Code DNA')
  const dna = page.getByRole('region', { name: 'Code DNA' })
  await dna.getByRole('combobox').selectOption('src/queue.js')
  await expect(dna.getByRole('img')).toHaveAccessibleName(/13 lines over 6 moments/)
  await expect(dna).toContainText('8 of 13')
  const box = (await dna.getByRole('img').boundingBox())!
  await page.mouse.click(box.x + box.width * 0.42, box.y + 40)
  expect(await shown(page)).toBe(3)
  await line(page).press('ArrowRight') // a change to the other file
  expect(await shown(page)).toBe(4)
  await expect(dna.getByRole('combobox')).toHaveValue('0')
  await dna.getByRole('button', { name: /shift\(\)\?\.item/ }).click()
  expect(await shown(page)).toBe(8)
  // Something was drawn, in the colours of the past and of now.
  const colours = await dna.locator('canvas').evaluate((c: HTMLCanvasElement) => new Set(Array.from({ length: 60 }, (_, i) => [...c.getContext('2d')!.getImageData(Math.floor((c.width * i) / 60), 24 * devicePixelRatio, 1, 1).data].join())).size)
  expect(colours).toBeGreaterThan(2)
})

test('versions of one file next to each other', async ({ page }) => {
  await openSample(page)
  await studio(page, 'Versions')
  const wall = page.getByRole('region', { name: 'Versions' })
  await wall.getByRole('combobox').selectOption('src/queue.js')
  await expect(wall.getByRole('article')).toHaveCount(3)
  await expect(wall.getByRole('article').last()).toContainText('Highest priority first')
  await line(page).press('Home')
  await expect(wall.getByRole('article')).toHaveCount(1)
  await wall.getByRole('combobox').selectOption('src/index.js')
  await expect(wall.getByRole('status')).toHaveText('This file did not exist yet at this moment.')
})

test('statistics come from the recorded steps', async ({ page }) => {
  await openSample(page)
  await studio(page, 'Statistics')
  const stats = page.getByRole('region', { name: 'Statistics' })
  await expect(stats).toContainText('Steps11')
  await expect(stats).toContainText('2 branches, 0 merges, 0 restores, 2 snapshots')
  await expect(stats.getByRole('table').last().getByRole('row').nth(1)).toContainText('src/queue.js')
  const chart = stats.getByRole('img', { name: /per day/ })
  await chart.press('End')
  await expect(stats.getByRole('status').first()).toContainText(/written, .* deleted/)
  await stats.getByRole('button', { name: 'src/index.js' }).click()
  await expect(page.getByRole('region', { name: 'Code DNA' }).getByRole('combobox')).toHaveValue('1')
})

test('an address of the Studio opens it, and a second tab can look but not change', async ({ page, context }) => {
  await openSample(page)
  const other = await context.newPage()
  await other.goto(`${page.url()}/studio/branches`)
  const graph = other.getByRole('region', { name: 'Branches' })
  await graph.getByRole('button', { name: /heap/ }).click()
  await expect(graph.getByRole('button', { name: 'Work on this branch' })).toBeDisabled()
  await other.keyboard.press('Escape')
  await other.getByRole('button', { name: 'Back to live' }).click()
  await row(other, 'queue.js').click()
  await layer(other, 'Deleted lines')
  await expect(ghost(other)).toHaveCount(1)
  await expect(ghost(other).getByRole('button', { name: 'Bring back' })).toHaveCount(0)
})

test('an empty project has something to say in every view', async ({ page }) => {
  await page.goto('/app')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await expect(row(page, 'main.js')).toBeVisible()
  await studio(page, 'Code DNA')
  await expect(page.getByRole('region', { name: 'Code DNA' })).toBeVisible()
  await view(page, 'Versions').click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await view(page, 'Statistics').click()
  await expect(page.getByText('Nothing has been changed yet.')).toBeVisible()
})

// ------------------------------------------------------------ found by the review

/** Later, so that what comes next is a point of its own. The clock has to be installed before the page loads. */
async function later(page: Page) {
  await saved(page)
  await page.clock.setSystemTime(await page.evaluate(() => Date.now()) + 6 * 60_000)
}

test('lines come back where they are shown, also after something was written below them', async ({ page }) => {
  await page.clock.install()
  await newProject(page, 'alpha one\nbeta two\nomega last')
  await later(page)
  await layer(page, 'Deleted lines')
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(ghost(page)).toContainText('omega last')
  await later(page)
  await page.keyboard.press('Enter')
  await page.keyboard.type('zeta new')
  await expect(ghost(page)).toHaveCount(1)
  // Wait until it is drawn between the two lines, as the reader sees it.
  const seen = () => page.locator('.cm-content').evaluate((el) => [...el.children].map((c) => (c.classList.contains('cm-ghost') ? 'GHOST' : c.textContent)))
  await expect.poll(seen).toEqual(['alpha one', 'beta two', 'GHOST', 'zeta new'])
  await ghost(page).getByRole('button', { name: 'Bring back' }).click()
  expect(await text(page)).toBe('alpha one\nbeta two\nomega last\nzeta new')
})

test('the layers keep up with slow typing inside one step', async ({ page }) => {
  await openSample(page)
  await row(page, 'queue.js').click()
  await layer(page, 'Heatmap')
  const said = page.getByRole('group', { name: 'Heatmap' }).getByRole('status')
  await expect(said).toContainText('3 lines rewritten')
  await editor(page).getByText('#items = []').click()
  await page.keyboard.press('End')
  for (const k of ['a', 'b', 'Enter', 'Enter']) {
    await page.keyboard.press(k)
    await page.waitForTimeout(700)
  }
  await expect(said).toContainText('4 lines rewritten')
  await expect(page.locator('.cm-heats')).toContainText('2×')
})

test('word ages are drawn in both editors', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+Backslash')
  await layer(page, 'Word ages')
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('both')
  for (const i of [0, 1]) await expect(page.locator('.cm-content').nth(i).locator('.age-4', { hasText: 'both' })).toBeVisible()
})

test('the focus is never lost on the way in, inside and out', async ({ page }) => {
  await openSample(page)
  const lost = () => page.evaluate(() => document.activeElement === document.body)
  await page.getByRole('button', { name: 'Studio', exact: true }).press('Enter')
  await expect(view(page, 'Replay')).toBeFocused()
  await view(page, 'Branches').press('Enter')
  await page.getByRole('region', { name: 'Branches' }).getByRole('button', { name: /heap/ }).press('Enter')
  await page.getByRole('button', { name: 'Work on this branch' }).press('Enter')
  expect(await lost()).toBe(false)
  await page.getByRole('button', { name: 'Editor', exact: true }).press('Enter')
  await expect(editor(page)).toBeFocused()
})

test('looking at other files in the Studio opens no tabs, and a deleted file can be looked at too', async ({ page }) => {
  await openSample(page)
  await row(page, 'README.md').hover()
  await row(page, 'README.md').press('Delete')
  const sure = page.getByRole('dialog').getByRole('button', { name: /Delete/ })
  if (await sure.count()) await sure.click()
  await expect(row(page, 'README.md')).toHaveCount(0)
  await page.keyboard.press('Alt+s')
  await view(page, 'Versions').click()
  const wall = page.getByRole('region', { name: 'Versions' })
  await wall.getByRole('combobox').selectOption('README.md')
  await expect(wall.getByRole('article')).toContainText('Job queue')
  expect(await shown(page)).toBe(12) // live, as before
  await wall.getByRole('combobox').selectOption('src/queue.js')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tab', { name: /\.(js|md)/ })).toHaveCount(1)
})

test('a very long history: only the rows in sight are drawn', async ({ page }) => {
  await page.goto('/app')
  await page.getByRole('button', { name: 'New project' }).first().waitFor()
  const id = await longHistory(page)
  await page.goto(`/app/${id}/studio/branches`)
  const rows = page.getByRole('region', { name: 'Branches' }).getByRole('listitem')
  await expect(rows.first()).toContainText('you are here')
  await page.evaluate(() => {
    const seen = window as unknown as { long: number }
    seen.long = 0
    new PerformanceObserver((l) => { for (const e of l.getEntries()) seen.long = Math.max(seen.long, e.duration) }).observe({ type: 'longtask' })
  }).catch(() => { /* only Chrome tells about long tasks */ })
  await line(page).press('Home')
  await expect(page.getByRole('region', { name: 'Branches' }).locator('[aria-current]')).toContainText('Started with')
  expect(await rows.count()).toBeLessThan(80)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { long: number }).long ?? 0)).toBeLessThan(400)
})

for (const theme of ['dark', 'light']) {
  test(`no accessibility faults in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('tte:theme', t), theme)
    await openSample(page)
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([])
    }
    await row(page, 'queue.js').click()
    for (const name of ['Word ages', 'Heatmap', 'Deleted lines']) {
      await layer(page, name)
      await page.waitForTimeout(300)
      await check(name)
    }
    for (const name of ['Replay', 'Branches', 'Code DNA', 'Versions', 'Statistics']) {
      if (name === 'Replay') await studio(page)
      else await view(page, name).click()
      await page.waitForTimeout(300)
      await check(name)
    }
  })
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } })
  test('every view fits', async ({ page }) => {
    await openSample(page)
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Open the Studio' }).click()
    for (const name of ['Replay', 'Branches', 'Code DNA', 'Versions', 'Statistics']) {
      await view(page, name).click()
      await expect(line(page)).toBeInViewport()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
      for (const b of await page.locator('main button:visible, main select:visible').all()) {
        const box = await b.boundingBox()
        if (box) expect(box.height, await b.textContent() ?? '').toBeGreaterThanOrEqual(28)
      }
    }
  })
})
