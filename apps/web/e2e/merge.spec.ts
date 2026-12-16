import { expect, type Page, test } from '@playwright/test'
import { body, map, newDocument, openSample, saved, stored, text } from './helpers.ts'

const screen = (page: Page) => page.getByRole('region', { name: 'Merge result' })
const go = (page: Page) => page.getByRole('button', { name: 'Merge', exact: true })
const shown = (page: Page) => map(page).getAttribute('aria-valuenow')
const open = async (page: Page) => {
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await expect(screen(page)).toBeFocused()
}
const start = 'The tide came in without a sound. We watched it from the harbour wall, the two of us, with our shoes off.\n\n'
  + 'Nobody spoke for a long time. The boats turned on their ropes. Somewhere behind us a radio was playing. Then Mara laughed, and the whole evening came loose.'
const ours = '\n\n“You always do that,” she said. “You wait for it to be over before you look.”\n\nSo I looked.'
const theirs = '\n\nWe went home barefoot.'

for (const [button, ending] of [['Keep Main', ours], ['Keep Shorter ending', theirs], ['Keep both', ours + theirs]] as const) {
  test(`settling the sample's conflict: ${button}`, async ({ page }) => {
    await openSample(page)
    await open(page)
    await expect(page.getByLabel('Branch to merge')).toHaveText('Shorter ending')
    await expect(page.getByText('1 conflict to settle')).toBeVisible()
    await expect(go(page)).toBeDisabled()
    await screen(page).getByRole('button', { name: button }).click()
    await go(page).click()
    await expect(screen(page)).toHaveCount(0)
    await expect(body(page)).toBeFocused()
    expect(await text(page)).toBe(start + ending)
    expect(await shown(page)).toBe('13')
    await saved(page)
    await page.reload()
    await saved(page)
    expect(await text(page)).toBe(start + ending)
    await expect(map(page)).toHaveAttribute('aria-valuetext', /Merged Shorter ending into Main/)
    await page.keyboard.press('Control+z')
    expect(await text(page)).toBe(start + ours)
  })
}

test('writing my own answer, by keyboard alone, and changing my mind', async ({ page }) => {
  await openSample(page)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('merge a')
  await page.keyboard.press('Enter')
  await expect(screen(page)).toBeFocused()
  await page.keyboard.press('Alt+ArrowDown')
  await page.keyboard.press('Tab')
  await expect(screen(page).getByRole('button', { name: 'Keep Main' })).toBeFocused()
  await page.keyboard.press('Enter')
  await screen(page).getByRole('button', { name: 'Write my own' }).press('Enter')
  const own = screen(page).getByLabel('Your own text for conflict 1')
  await expect(own).toBeFocused()
  await expect(own).toHaveValue(ours + theirs)
  await page.keyboard.press('Control+a')
  await page.keyboard.type(' The end.')
  await go(page).press('Enter')
  expect(await text(page)).toBe(`${start} The end.`)
})

test('leaving changes nothing, and asks first once something is settled', async ({ page }) => {
  await openSample(page)
  const before = await stored(page)
  await open(page)
  await page.keyboard.press('Escape')
  await expect(screen(page)).toHaveCount(0)

  await open(page)
  await screen(page).getByRole('button', { name: 'Keep both' }).click()
  await page.keyboard.press('Escape')
  const ask = page.getByRole('dialog', { name: 'Stop merging?' })
  await ask.getByRole('button', { name: 'Keep merging' }).click()
  await expect(screen(page).getByRole('button', { name: 'Keep both' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Alt+c') // another mode asks too
  await ask.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Comparison' })).toBeVisible()
  expect(await stored(page)).toEqual(before)

  await page.keyboard.press('Escape')
  await open(page)
  await screen(page).getByRole('button', { name: 'Keep both' }).click()
  await page.goBack() // cannot ask, so nothing may have been written
  await page.goForward()
  await saved(page)
  expect(await stored(page)).toEqual(before)
  await expect(screen(page)).toHaveCount(0)
})

test('a clean merge at an old version, with the branch picked on the map', async ({ page }) => {
  await openSample(page)
  await map(page).focus()
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft') // 11, then 8
  expect(await shown(page)).toBe('8')
  await open(page)
  await expect(page.getByText('This starts a new branch from version 8.')).toBeVisible()
  await expect(page.getByLabel('Branch to merge')).toHaveValue('10')
  const b = (await map(page).boundingBox())!
  await page.mouse.click(b.x + 28 + 5 * 60, b.y + 34 + 42) // any stop on Mara laughs
  await expect(page.getByLabel('Branch to merge')).toHaveValue('6')
  expect(await shown(page)).toBe('8')
})

test('edits to different places merge without questions', async ({ page }) => {
  await newDocument(page, 'one two three')
  await page.waitForTimeout(1100)
  await page.keyboard.type(' four')
  await page.waitForTimeout(1100)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Home')
  await page.keyboard.type('zero ')
  await open(page)
  await expect(page.getByText('No conflicts')).toBeVisible()
  await expect(screen(page).locator('ins')).toHaveText([' four'])
  await go(page).click()
  expect(await text(page)).toBe('zero one two three four')
})

test('with nothing to merge, it says why', async ({ page }) => {
  await newDocument(page, 'alone')
  await page.getByRole('button', { name: 'Merge a branch' }).click()
  await expect(page.getByText('There is no other branch to merge.')).toBeVisible()
})
