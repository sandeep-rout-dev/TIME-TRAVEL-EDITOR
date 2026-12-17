import { expect, test } from '@playwright/test'

const PAGES = [['/docs', 'Architecture'], ['/docs/algorithms', 'Algorithms'], ['/docs/benchmarks', 'Benchmarks']] as const

test('the docs lead from one page to the next', async ({ page }) => {
  await page.goto('/docs')
  for (const [path, title] of PAGES) {
    await page.getByRole('navigation', { name: 'Docs' }).getByRole('link', { name: title }).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Docs' }).getByRole('link', { name: title })).toHaveAttribute('aria-current', 'page')
  }
})

test('every link on the reading pages leads somewhere', async ({ page, request }) => {
  const seen = new Set<string>()
  for (const path of ['/', ...PAGES.map(([p]) => p)]) {
    await page.goto(path)
    for (const href of await page.getByRole('link').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href))) {
      const url = new URL(href)
      if (url.origin !== new URL(page.url()).origin) {
        expect(url.href).toMatch(/^https:\/\/github\.com\/sandeep-rout-dev\/TIME-TRAVEL-EDITOR/)
        continue
      }
      if (seen.has(url.href)) continue
      seen.add(url.href)
      const r = await request.get(url.href)
      expect(r.status(), url.href).toBe(200)
      if (url.hash) expect(await r.text(), url.href).toContain(`id="${url.hash.slice(1)}"`)
    }
  }
  expect(seen.size).toBeGreaterThan(6)
})
