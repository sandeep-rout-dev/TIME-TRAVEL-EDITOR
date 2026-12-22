import { expect, type Page } from '@playwright/test'

export const body = (page: Page) => page.getByLabel('Document text')
export const map = (page: Page) => page.getByRole('slider', { name: 'History' })
export const status = (page: Page) => page.getByTestId('save')
export const text = (page: Page) => body(page).evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => (l.querySelector('.cm-placeholder') ? '' : l.textContent ?? '')).join('\n'))

/** Opens the sample every new visitor gets. */
export async function openSample(page: Page) {
  await page.goto('/app')
  await page.getByRole('link', { name: 'Harbour, late' }).click()
  await expect(status(page)).toHaveText('Saved on this device')
}

export async function newDocument(page: Page, content = '') {
  await page.goto('/app')
  await page.getByRole('button', { name: 'New document' }).first().click()
  await expect(status(page)).toHaveText('Saved on this device')
  if (content) {
    await page.keyboard.type(content)
    await saved(page)
  }
}

export async function saved(page: Page) {
  await page.waitForTimeout(50)
  await expect(status(page)).toHaveText('Saved on this device')
}

/** What is stored for the open document, read straight from IndexedDB. */
export const stored = (page: Page) => page.evaluate(() => new Promise<{ title: string; versions: number; head: number; preview: string }>((ok, fail) => {
  const open = indexedDB.open('rootline')
  open.onerror = () => fail(open.error)
  open.onsuccess = () => {
    const get = open.result.transaction('docs').objectStore('docs').get(location.pathname.split('/').pop()!)
    get.onsuccess = () => { open.result.close(); ok(get.result) }
  }
}))

/** Overwrites one stored version with nonsense. */
export const damage = (page: Page, id: string, version: number) => page.evaluate(([doc, what]) => new Promise<void>((ok, fail) => {
  const open = indexedDB.open('rootline')
  open.onsuccess = () => {
    const tx = open.result.transaction('versions', 'readwrite')
    tx.objectStore('versions').put({ doc, id: what, parents: 'broken' })
    tx.oncomplete = () => { open.result.close(); ok() }
    tx.onerror = () => fail(tx.error)
  }
}), [id, version] as const)

/** Pastes plain text. The event is made by hand, because Firefox empties the clipboard of made-up ones. */
export const paste = (page: Page, content: string) => body(page).evaluate((el, t) => {
  const data = new DataTransfer()
  data.setData('text/plain', t)
  const e = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'clipboardData', { value: data })
  el.dispatchEvent(e)
}, content)
