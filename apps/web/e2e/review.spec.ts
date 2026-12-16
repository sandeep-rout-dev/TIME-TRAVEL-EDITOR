// Problems found by an independent review. Each test failed before its fix.
import { readFile } from 'node:fs/promises'
import { gunzip } from '@rootline/core'
import { expect, type Page, test } from '@playwright/test'
import { body, damage, map, newDocument, openSample, saved, status, stored, text } from './helpers.ts'

/** Lets a test make every write in the worker fail, and heal it again. */
async function breakable(page: Page) {
  await page.route('**/worker-*.js', async (route) => {
    const r = await route.fetch()
    const trap = `const put = IDBObjectStore.prototype.put; let broken = false; new BroadcastChannel('test').onmessage = (e) => { broken = e.data }; IDBObjectStore.prototype.put = function (...a) { if (broken) throw new Error('disk full'); return put.apply(this, a) };`
    await route.fulfill({ response: r, body: trap + (await r.text()) })
  })
  return (on: boolean) => page.evaluate((v) => { const c = new BroadcastChannel('test'); c.postMessage(v); c.close() }, on)
}

test.describe('damaged documents', () => {
  for (const [what, version] of [['the current version', 12], ['an older version', 8]] as const) {
    test(`damage to ${what}: opens with what survived, every time`, async ({ page }) => {
      await openSample(page)
      const url = page.url()
      await page.goto('/app')
      await damage(page, url.split('/').pop()!, version)
      await page.goto(url)
      await expect(page.getByRole('alert')).toContainText('could not be read')
      await saved(page)
      await page.reload()
      await saved(page)
      await expect(map(page)).toHaveAttribute('aria-valuemax', String(version - 1))
      // What was set aside can still be fetched later.
      const file = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Download' }).click()
      await page.getByRole('menuitem', { name: 'Versions set aside as damaged' }).click()
      expect((await file).suggestedFilename()).toContain('set aside')
    })
  }

  test('downloading one from the list says what is missing', async ({ page }) => {
    await openSample(page)
    const id = page.url().split('/').pop()!
    await page.goto('/app')
    await damage(page, id, 8)
    await page.getByRole('button', { name: 'Options for Harbour, late' }).click()
    const file = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: 'Download the whole history' }).click()
    await file
    await expect(page.getByRole('alert')).toContainText('5 damaged versions')
  })
})

test.describe('leaving with unsaved writing', () => {
  test('Back after a failed save keeps the writing, and it is saved once possible', async ({ page }) => {
    const fail = await breakable(page)
    await newDocument(page, 'safe ')
    const url = page.url()
    await fail(true)
    await page.keyboard.type('risky')
    await expect(status(page)).toHaveText('Could not save')
    await page.goBack()
    await expect(page.getByRole('alert')).toContainText('“Untitled” has writing that could not be saved')
    await page.getByRole('link', { name: 'Open it' }).click()
    expect(page.url()).toBe(url)
    expect(await text(page)).toBe('safe risky')
    await expect(status(page)).toHaveText('Could not save')
    await page.goBack()
    await fail(false)
    await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 20_000 })
    await page.goto(url)
    await saved(page)
    expect(await text(page)).toBe('safe risky')
  })

  test('leaving while still saving reports a failure afterwards', async ({ page }) => {
    const fail = await breakable(page)
    await newDocument(page, 'safe ')
    await fail(true)
    await page.keyboard.type('risky')
    await page.getByRole('button', { name: 'All documents' }).click()
    await expect(page.getByRole('alert')).toContainText('could not be saved')
  })

  test('the history file includes what has not been saved', async ({ page }) => {
    const fail = await breakable(page)
    await newDocument(page, 'safe ')
    await fail(true)
    await page.keyboard.type('risky')
    await expect(status(page)).toHaveText('Could not save')
    const file = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    await page.getByRole('menuitem', { name: 'The whole history' }).click()
    expect(await gunzip(new Uint8Array(await readFile(await (await file).path())))).toContain('risky')
  })

  test('a title being typed is kept when going back', async ({ page }) => {
    await newDocument(page)
    await page.getByLabel('Document title').fill('Half typed')
    await page.goBack()
    await expect(page.getByRole('link', { name: 'Half typed' })).toBeVisible()
  })
})

test('a worker that cannot start is reported, not restarted forever', async ({ page }) => {
  let asked = 0
  await page.route('**/worker-*.js', (r) => { asked++; return r.fulfill({ status: 404, body: '' }) })
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Rootline can’t reach its storage' })).toBeVisible()
  await page.waitForTimeout(1500)
  expect(asked).toBeLessThan(8)
})

test.describe('map', () => {
  async function manyLines(page: Page) {
    await newDocument(page, 'base ')
    for (let i = 0; i < 7; i++) {
      await map(page).press('Home')
      await body(page).click()
      await page.keyboard.type(`b${i} `)
    }
    await saved(page)
  }
  const inView = async (page: Page) => {
    const dock = (await page.getByRole('region', { name: 'History map' }).boundingBox())!
    const stop = (await map(page).locator('circle[r="11"]').boundingBox())!
    return stop.y >= dock.y && stop.y + stop.height <= dock.y + dock.height
  }

  test('the current version is always in sight, and the wheel reaches every row', async ({ page }) => {
    await manyLines(page)
    await expect.poll(() => inView(page)).toBe(true)
    await map(page).press('Home')
    await expect.poll(() => inView(page)).toBe(true)
    const b = (await page.getByRole('region', { name: 'History map' }).boundingBox())!
    await page.mouse.move(b.x + 300, b.y + 120)
    await page.mouse.wheel(0, 400)
    await expect.poll(() => map(page).locator('..').evaluate((e) => e.scrollTop)).toBeGreaterThan(50)
  })

  test('after clicking a stop you can type at once', async ({ page }) => {
    await openSample(page)
    const b = (await map(page).boundingBox())!
    await page.mouse.click(b.x + 28 + 2 * 60, b.y + 34)
    await page.keyboard.type('New ')
    await expect(page.getByTestId('where')).toContainText('Branch 4')
    expect(await text(page)).toContain('New')
  })

  test('hiding the map in the middle of a drag goes back to the current version', async ({ page }) => {
    await openSample(page)
    const b = (await map(page).boundingBox())!
    await page.mouse.move(b.x + 28 + 2 * 60, b.y + 34)
    await page.mouse.down()
    await expect(map(page)).toHaveAttribute('aria-valuenow', '2')
    await page.keyboard.press('Alt+m')
    await expect(body(page)).toContainText('So I looked.')
    await page.mouse.up()
  })

  test('a quick drag while composing ends with screen and history agreeing', async ({ page, context }) => {
    await newDocument(page, 'one two three ')
    const cdp = await context.newCDPSession(page)
    for (const t of ['ज', 'जी']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length })
    const b = (await map(page).boundingBox())!
    await page.mouse.move(b.x + 28 + 60, b.y + 34)
    await page.mouse.down()
    await page.mouse.move(b.x + 28 + 2 * 60, b.y + 34, { steps: 3 })
    await page.mouse.up()
    await page.waitForTimeout(700)
    await saved(page)
    const on = Number(await map(page).getAttribute('aria-valuenow'))
    expect((await stored(page)).head).toBe(on)
  })
})

test('a copy that cannot be made says so', async ({ page, context }) => {
  const fail = await breakable(page)
  await newDocument(page, 'precious ')
  const other = await context.newPage()
  await other.goto('/app')
  await other.getByRole('button', { name: 'Options for Untitled' }).click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await other.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.bringToFront()
  await page.keyboard.type('words')
  await expect(page.getByText('was deleted in another tab')).toBeVisible()
  await fail(true)
  await page.getByRole('button', { name: 'Keep it as a new document' }).click()
  await expect(page.getByText('Could not keep it: disk full')).toBeVisible()
  await fail(false)
  await page.getByRole('button', { name: 'Keep it as a new document' }).click()
  await expect(page.getByLabel('Document title')).toHaveValue('Untitled (copy)')
})
