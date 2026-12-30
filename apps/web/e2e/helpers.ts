import { expect, type Page } from '@playwright/test'

export const code = (page: Page) => page.locator('.cm-content').first()
export const timeline = (page: Page) => page.getByRole('slider', { name: 'Timeline' })
export const status = (page: Page) => page.getByTestId('save')
export const text = (page: Page) => code(page).evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent ?? '').join('\n'))

/** Opens the sample every new visitor gets. */
export async function openSample(page: Page) {
  await page.goto('/app')
  await page.getByRole('link', { name: 'job-queue' }).click()
  await expect(code(page)).toContainText('new Queue()')
}

export async function newProject(page: Page, content = '') {
  await page.goto('/app')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await expect(page.getByRole('treeitem', { name: 'main.js' })).toBeVisible()
  await code(page).click()
  if (content) {
    await page.keyboard.type(content)
    await saved(page)
  }
}

export async function saved(page: Page) {
  await page.waitForTimeout(50)
  await expect(status(page)).toHaveText('Saved on this device')
}

/** Changes what is stored, straight in IndexedDB. */
export const tamper = (page: Page, store: string, key: (string | number)[], value: object | null) => page.evaluate(([s, k, v]) => new Promise<void>((ok, fail) => {
  const open = indexedDB.open('rootline')
  open.onsuccess = () => {
    const tx = open.result.transaction(s, 'readwrite')
    if (v) tx.objectStore(s).put(v)
    else tx.objectStore(s).delete(k)
    tx.oncomplete = () => { open.result.close(); ok() }
    tx.onerror = () => fail(tx.error)
  }
}), [store, key, value] as const)
