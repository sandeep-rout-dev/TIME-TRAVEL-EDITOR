// The comparison with simpler methods, on the two pages that show it.
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const { cells } = JSON.parse(readFileSync('src/charts/comparison.json', 'utf8')) as { cells: { size: number; method: string }[] }
test.skip(cells.length === 0, 'nothing measured yet')

const PAGES = ['/docs/benchmarks', '/under-the-hood']

for (const path of PAGES) for (const colorScheme of ['light', 'dark'] as const) for (const width of [1280, 360]) {
  test(`${path}, ${colorScheme}, ${width} px wide: accessible, and nothing sticks out`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('tte:theme', t), colorScheme)
    await page.setViewportSize({ width, height: 800 })
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Beside simpler methods' })).toBeVisible()
    await page.getByText('The numbers as a table').first().click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    const figures = page.locator('figure:has(figcaption)')
    for (let i = 0; i < 2; i++) await figures.nth(i).screenshot({ path: `test-results/shots/${path.replaceAll('/', '-')}-${colorScheme}-${width}-${i}.png` })
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
  })
}

test('the buttons change the length of the text, and the keyboard reads the chart', async ({ page }) => {
  await page.goto('/docs/benchmarks')
  const memory = page.locator('figure:has(figcaption:text-is("Memory for all versions"))')
  await memory.getByText('The numbers as a table').click()
  const before = await memory.getByRole('table').innerText()
  await page.getByRole('group', { name: 'Length of the text' }).getByRole('button', { name: '1 MB' }).click()
  expect(await memory.getByRole('table').innerText()).not.toBe(before)
  await expect(page.getByText('Full copies not shown')).toBeVisible()
  await memory.getByRole('img').focus()
  await page.keyboard.press('End')
  await expect(memory.getByRole('status')).toContainText('10,000 versions')
  await page.keyboard.press('Escape')
  await expect(memory.getByRole('status')).toBeEmpty()
  await expect(memory.getByTestId('figures')).toHaveCount(0)
})

test('without JavaScript the benchmarks page still shows the charts and their numbers', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage()
  await page.goto('/docs/benchmarks')
  const memory = page.locator('figure:has(figcaption:text-is("Memory for all versions"))')
  await expect(memory.getByRole('img')).toBeVisible()
  await memory.getByText('The numbers as a table').click()
  await expect(memory.getByRole('table')).toContainText('TTE')
})

for (const width of [375, 700, 1280]) test(`the names in the first chart never cover each other or a mark, ${width} px wide`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/docs/benchmarks')
  const chart = page.locator('figure', { hasText: 'Memory against speed' })
  const covered: string[] = []
  for (const kind of ['Someone writing', 'Edits all over']) for (const size of ['10 KB', '100 KB', '1 MB']) {
    await page.getByRole('button', { name: kind }).click()
    await page.getByRole('group', { name: 'Length of the text' }).getByRole('button', { name: size, exact: true }).click()
    await expect(chart.locator('figcaption')).toContainText(`versions of ${size}`)
    expect(await chart.getByText('TTE', { exact: true }).count()).toBe(1)
    covered.push(...await chart.evaluate((figure, where) => {
      const marks = [...figure.querySelectorAll('svg[role=img] > g')].filter((g) => g.querySelector('circle[fill=transparent]'))
      const names = marks.flatMap((g, i) => [...g.querySelectorAll('text')].map((t) => ({ i, name: t.textContent, box: t.getBoundingClientRect() })))
      const drawn = marks.map((g) => g.children[1]!.getBoundingClientRect())
      const meet = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      return names.flatMap((n) => [
        ...names.filter((o) => o.i > n.i && meet(n.box, o.box)).map((o) => `${where}: ${n.name} and ${o.name}`),
        ...drawn.filter((d, i) => i !== n.i && meet(n.box, d)).map(() => `${where}: ${n.name} and a mark`),
      ])
    }, `${kind}, ${size}`))
  }
  expect(covered).toEqual([])
})
