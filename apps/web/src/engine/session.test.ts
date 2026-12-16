import 'fake-indexeddb/auto'
import { History, HistoryWriter, type SaveBatch } from '@rootline/core'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Storage } from './protocol.ts'
import { DocSession } from './session.ts'
import { joined } from './testing.ts'

const named = (name: string) => Object.assign(new Error(name), { name })
const until = (check: () => boolean) => vi.waitFor(() => { if (!check()) throw new Error('not yet') }, { timeout: 3000, interval: 5 })

/** Stands in for window and document. */
function page() {
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  return {
    window, document,
    hide() { document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange')) },
    /** Whether the browser would warn before closing. */
    leaving() { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented },
  }
}

let lockId = 0
const freshId = () => `doc-${lockId++}`

describe('saving', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }) })
  afterEach(() => { vi.useRealTimers() })

  async function setup() {
    const stored = new HistoryWriter(new History('start')).collect()
    const writes: SaveBatch[] = []
    let next: () => Promise<void> = async () => {}
    let restarted = () => {}
    const storage = {
      async open(_id, on) {
        on.text('start', { title: 'T' } as never)
        on.nodes(structuredClone(stored.nodes))
        on.versions(structuredClone(stored.versions))
        return { meta: { title: 'T' } as never, head: 0, nextNodeId: stored.nextNodeId, lineNames: [], aside: 0, report: { kept: 1, dropped: 0, problem: null } }
      },
      write(_id, batch) { writes.push(batch); return next() },
      onRestart(fn) { restarted = fn; return () => {} },
    } as Partial<Storage> as Storage
    const p = page()
    const s = DocSession.open(storage, freshId(), { page: p })
    await vi.advanceTimersByTimeAsync(50)
    expect(s.getView().phase).toBe('ready')
    const type = (text = 'x') => { s.history.insert(0, text); s.changed() }
    return { s, p, writes, type, save: () => s.getView().save, onWrite: (f: typeof next) => { next = f }, restart: () => restarted() }
  }

  test('500 ms after the last change', async () => {
    const { writes, type, save } = await setup()
    type()
    expect(save()).toBe('saving')
    await vi.advanceTimersByTimeAsync(499)
    type()
    await vi.advanceTimersByTimeAsync(499)
    expect(writes.length).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect([writes.length, save()]).toEqual([1, 'saved'])
  })

  test('at least every 3 s during nonstop typing', async () => {
    const { writes, type } = await setup()
    for (let t = 0; t < 6000; t += 100) { type(); await vi.advanceTimersByTimeAsync(100) }
    expect(writes.length).toBeGreaterThanOrEqual(2)
    expect(writes.length).toBeLessThanOrEqual(3)
  })

  test('at once when the page is hidden', async () => {
    const { p, writes, type } = await setup()
    type()
    p.hide()
    await vi.advanceTimersByTimeAsync(0)
    expect(writes.length).toBe(1)
  })

  test('one write at a time, and changes made meanwhile follow', async () => {
    const { s, writes, type, save, onWrite } = await setup()
    let finish = () => {}
    onWrite(() => new Promise((ok) => { finish = ok }))
    type()
    await vi.advanceTimersByTimeAsync(500)
    type('second ')
    await vi.advanceTimersByTimeAsync(5000)
    expect(writes.length).toBe(1)
    onWrite(async () => {})
    finish()
    await vi.advanceTimersByTimeAsync(600)
    expect([writes.length, save()]).toEqual([2, 'saved'])
    expect(writes[1]!.head).toBe(s.history.head.id)
  })

  test('failures are retried after 2, 4, 8 … 60 s with everything included, and closing warns', async () => {
    const { p, writes, type, save, onWrite } = await setup()
    expect(p.leaving()).toBe(false)
    onWrite(async () => { throw new Error('full') })
    type('one ')
    await vi.advanceTimersByTimeAsync(500)
    expect([writes.length, save()]).toEqual([1, 'failed'])
    let seen = 1
    for (const wait of [2000, 4000, 8000, 16000, 32000, 60000, 60000]) {
      await vi.advanceTimersByTimeAsync(wait - 1)
      expect(writes.length).toBe(seen)
      await vi.advanceTimersByTimeAsync(1)
      expect(writes.length).toBe(++seen)
    }
    expect(p.leaving()).toBe(true) // and tries once more straight away
    onWrite(async () => {})
    type('two ')
    await vi.advanceTimersByTimeAsync(60000)
    expect([save(), p.leaving()]).toEqual(['saved', false])
    expect(writes.at(-1)!.versions.map((v) => v.id)).toEqual([1, 2])
  })

  test('typing while saving fails does not hurry the next try', async () => {
    const { writes, type, onWrite } = await setup()
    onWrite(async () => { throw new Error('full') })
    type()
    await vi.advanceTimersByTimeAsync(500 + 2000)
    expect(writes.length).toBe(2)
    type()
    await vi.advanceTimersByTimeAsync(3999)
    expect(writes.length).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(writes.length).toBe(3)
  })

  test('retry() tries at once, and a restarted worker is given everything unsaved', async () => {
    const { s, writes, type, save, onWrite, restart } = await setup()
    onWrite(async () => { throw new Error('stopped') })
    type()
    await vi.advanceTimersByTimeAsync(500)
    await s.retry()
    expect([writes.length, save()]).toEqual([2, 'failed'])
    onWrite(async () => {})
    restart()
    await vi.advanceTimersByTimeAsync(10)
    expect([writes.length, save()]).toEqual([3, 'saved'])
  })

  test('a document deleted elsewhere is not retried', async () => {
    const { p, writes, type, save, onWrite } = await setup()
    onWrite(async () => { throw named('MissingDocumentError') })
    type()
    await vi.advanceTimersByTimeAsync(500)
    expect(save()).toBe('deleted')
    type()
    await vi.advanceTimersByTimeAsync(100_000)
    expect([writes.length, save(), p.leaving()]).toEqual([1, 'deleted', true])
  })

  test('listeners hear of changes, and the view is stable between them', async () => {
    const { s, type } = await setup()
    const heard = vi.fn()
    const stop = s.subscribe(heard)
    expect(s.getView()).toBe(s.getView())
    const before = s.getView().revision
    type()
    expect(heard).toHaveBeenCalled()
    expect(s.getView().revision).toBeGreaterThan(before)
    stop()
    heard.mockClear()
    type()
    expect(heard).not.toHaveBeenCalled()
  })
})

describe('with real storage', () => {
  const ready = (s: DocSession) => until(() => s.getView().phase === 'ready')

  test('what was written is there after reopening', async () => {
    const { storage } = joined()
    const id = await storage.create('Essay', 'start')
    const s = DocSession.open(storage, id, { page: page() })
    await ready(s)
    s.history.insert(0, 'new ')
    s.history.checkout(0)
    s.history.insert(5, ' branch')
    s.history.nameLine(2, 'Other')
    s.changed()
    await s.close()
    const again = DocSession.open(storage, id, { page: page() })
    await ready(again)
    expect([again.history.size, again.history.text(), again.history.lineName(2)]).toEqual([3, 'start branch', 'Other'])
    await again.rename('Better title')
    expect(again.getView().meta!.title).toBe('Better title')
    expect((await storage.list())[0]!.title).toBe('Better title')
    await again.close()
  })

  test('a second window is locked until the first closes, then takes over the newest text', async () => {
    const { storage } = joined()
    const id = await storage.create('Essay', 'start')
    const first = DocSession.open(storage, id, { page: page() })
    await ready(first)
    const second = DocSession.open(storage, id, { page: page() })
    await until(() => second.getView().phase === 'locked')
    expect([second.history.text(), second.getView().available]).toEqual(['start', false])
    first.history.insert(0, 'new ')
    first.changed()
    await first.close()
    await until(() => second.getView().available)
    expect(second.getView().phase).toBe('locked')
    second.takeOver()
    await ready(second)
    expect(second.history.text()).toBe('new start')
    await second.close()
  })

  test('closing and opening again straight away is not mistaken for a second window', async () => {
    const { storage } = joined()
    const id = await storage.create('Essay', 'start')
    const first = DocSession.open(storage, id, { page: page() })
    await ready(first)
    first.history.insert(0, 'new ')
    first.changed()
    const write = storage.write
    storage.write = async (...a) => { await new Promise((ok) => setTimeout(ok, 100)); return write(...a) } // a slow last save
    void first.close()
    const second = DocSession.open(storage, id, { page: page() })
    const phases = new Set<string>()
    second.subscribe(() => phases.add(second.getView().phase))
    await ready(second)
    expect(phases).not.toContain('locked')
    expect(second.history.text()).toBe('new start')
    await second.close()
  })

  test('missing and unreadable documents', async () => {
    const { storage, store } = joined()
    const missing = DocSession.open(storage, 'nope', { page: page() })
    await until(() => missing.getView().phase === 'missing')
    const id = await storage.create('Essay', 'start')
    const tx = ((await store) as unknown as { db: IDBDatabase }).db.transaction('nodes', 'readwrite')
    tx.objectStore('nodes').clear()
    await new Promise((ok) => { tx.oncomplete = ok })
    const broken = DocSession.open(storage, id, { page: page() })
    await until(() => broken.getView().phase === 'unreadable')
    expect(broken.getView().problem).toContain('missing')
    expect(JSON.parse(await storage.rescued(id)).versions).toHaveLength(1)
    await Promise.all([missing.close(), broken.close()])
  })

  test('a deleted document can be kept as a copy with its history', async () => {
    const { storage } = joined()
    const id = await storage.create('Essay', 'start')
    const s = DocSession.open(storage, id, { page: page() })
    await ready(s)
    await storage.remove(id)
    s.history.insert(0, 'kept ')
    s.changed()
    await s.flush()
    expect(s.getView().save).toBe('deleted')
    const copy = await s.saveAsCopy('Essay (copy)')
    await s.close()
    const c = DocSession.open(storage, copy, { page: page() })
    await ready(c)
    expect([c.history.size, c.history.text(), c.history.text(0)]).toEqual([2, 'kept start', 'start'])
    await c.close()
  })

  test('leaving with unsaved writing keeps the session until it is saved', async () => {
    const { storage } = joined()
    const id = await storage.create('Essay', 'start')
    const p = page()
    const s = DocSession.open(storage, id, { page: p })
    await ready(s)
    const write = storage.write
    storage.write = async () => { throw new Error('full') }
    s.history.insert(0, 'kept ')
    s.changed()
    await s.close()
    let ended = false
    void s.ended.then(() => { ended = true })
    await new Promise((ok) => setTimeout(ok, 20))
    expect([ended, s.getView().save, p.leaving()]).toEqual([false, 'failed', true])
    s.resume()
    await s.flush() // the attempt that asking about closing started
    storage.write = write
    await s.retry()
    await new Promise((ok) => setTimeout(ok, 20))
    expect([ended, s.getView().save]).toEqual([false, 'saved']) // the user came back
    await s.close()
    await s.ended
    expect((await storage.list())[0]!.preview).toBe('kept start')
  })

  test('a worker that stops while opening is asked again', async () => {
    const { storage, crash } = joined()
    const id = await storage.create('Essay', 'start')
    const s = DocSession.open(storage, id, { page: page() })
    await until(() => s.getView().phase === 'loading')
    await new Promise((ok) => setTimeout(ok, 2))
    crash()
    await ready(s)
    expect(s.history.text()).toBe('start')
    await s.close()
  })
})

test('looking around in a locked window is not unsaved work', async () => {
  const { storage } = joined()
  const id = await storage.create('Essay', 'start')
  const first = DocSession.open(storage, id, { page: page() })
  await until(() => first.getView().phase === 'ready')
  first.history.insert(0, 'new ')
  first.changed()
  await first.flush()
  const p = page()
  const second = DocSession.open(storage, id, { page: p })
  await until(() => second.getView().phase === 'locked')
  second.history.checkout(0)
  second.changed()
  expect([second.getView().save, p.leaving()]).toEqual(['saved', false])
  await first.close()
  await second.close()
})
