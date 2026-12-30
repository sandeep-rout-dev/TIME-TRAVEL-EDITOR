import 'fake-indexeddb/auto' // IndexedDB globals (IDBKeyRange…) for Node
import { readFileSync } from 'node:fs'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { CorruptDocumentError, DocumentStore, exportHistory, hash53, History, MissingDocumentError, Project, ProjectAssembler, projectInfo, ProjectStore } from '../src/index.ts'
import { openDatabase } from '../src/persist/db.ts'

afterEach(() => { vi.restoreAllMocks() })

const got = <T>(r: IDBRequest<T>) => new Promise<T>((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
const ended = (tx: IDBTransaction) => new Promise<void>((ok, fail) => { tx.oncomplete = () => ok(); tx.onabort = () => fail(tx.error) })
const state = (p: Project, id = p.head.id) => Object.fromEntries(p.files(id).map((f) => [f.path, p.text(f.file, id)]))
const everything = (p: Project) => Array.from({ length: p.size }, (_, id) => {
  const { parents, createdAt, updatedAt, label, kind, changes } = p.version(id)
  return { parents, createdAt, updatedAt, label, kind, changes, state: state(p, id), line: p.lineOf(id) }
})

let time = 0
const now = () => time
async function raw(factory: IDBFactory) {
  return got(factory.open('rootline'))
}
async function dump(factory: IDBFactory, stores = ['docs', 'nodes', 'packs', 'versions', 'projects', 'files', 'entries', 'quarantine']) {
  const db = await raw(factory)
  const out: Record<string, unknown[]> = {}
  for (const s of stores) out[s] = await got(db.transaction(s).objectStore(s).getAll())
  db.close()
  return out
}
async function change(factory: IDBFactory, store: string, act: (s: IDBObjectStore) => void) {
  const db = await raw(factory)
  const tx = db.transaction(store, 'readwrite')
  act(tx.objectStore(store) as unknown as IDBObjectStore)
  await ended(tx)
  db.close()
}

/** main.js edited twice, readme edited and renamed, a branch, a deleted file, a name and a bookmark. */
async function sample() {
  time = 1000
  const factory = new IDBFactory()
  const store = await ProjectStore.open(factory, 'rootline', now)
  const { id, project: p } = await store.create('Demo', [['main.js', 'let a = 1'], ['readme.md', 'Hello']], { now })
  p.edit(0, [{ from: 9, to: 9, text: '2' }])
  p.edit(1, [{ from: 5, to: 5, text: '!' }])
  p.rename(1, 'about.md')
  p.create('lib/b.js', 'b')
  p.edit(0, [{ from: 10, to: 10, text: '3' }])
  p.checkout(2)
  p.remove([1])
  p.nameLine(p.lineOf(p.head.id), 'no readme')
  p.bookmark(3, 'renamed')
  await store.save(id, p)
  return { factory, store, id, p }
}
const reopen = async (factory: IDBFactory) => ProjectStore.open(factory, 'rootline', now)

describe('saving and opening', () => {
  test('a project comes back whole', async () => {
    const { factory, id, p } = await sample()
    const { project: q, report } = await (await reopen(factory)).load(id)
    expect(everything(q)).toEqual(everything(p))
    expect([q.head.id, q.lineName(6), q.fileCount]).toEqual([p.head.id, 'no readme', 3])
    expect(report).toEqual({ kept: 7, dropped: 0, problem: null, files: [] })
  })

  test('work goes on after opening, and is saved', async () => {
    const { factory, id } = await sample()
    const s = await reopen(factory)
    const { project: q } = await s.load(id)
    q.checkout(5)
    q.edit(0, [{ from: 11, to: 11, text: '4' }])
    q.create('c.js', 'c')
    await s.save(id, q)
    const { project: r } = await (await reopen(factory)).load(id)
    expect(state(r)).toEqual({ 'main.js': 'let a = 1234', 'about.md': 'Hello!', 'lib/b.js': 'b', 'c.js': 'c' })
    expect(everything(r)).toEqual(everything(q))
  })

  test('a save writes only what changed', async () => {
    const { store, id, p } = await sample()
    expect(await store.save(id, p)).toEqual({ files: 0, entries: 0, versions: 0, nodes: 0 })
    p.edit(0, [{ from: 0, to: 0, text: '/' }])
    expect(await store.save(id, p)).toEqual({ files: 1, entries: 1, versions: 1, nodes: 1 })
    p.edit(0, [{ from: 1, to: 1, text: '/' }])
    expect(await store.save(id, p)).toEqual({ files: 1, entries: 1, versions: 1, nodes: 1 })
  })

  test('a failed save changes nothing, and the next one catches up', async () => {
    const { factory, store, id, p } = await sample()
    const before = await dump(factory)
    p.edit(0, [{ from: 0, to: 0, text: '/' }])
    const put = IDBObjectStore.prototype.put
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'entries') throw new DOMException('full', 'QuotaExceededError')
      return put.apply(this, args)
    })
    await expect(store.save(id, p)).rejects.toThrow('full')
    spy.mockRestore()
    expect(await dump(factory)).toEqual(before)
    await store.save(id, p)
    expect(everything((await (await reopen(factory)).load(id)).project)).toEqual(everything(p))
  })

  test('projects are listed, renamed and removed', async () => {
    const { factory, store, id } = await sample()
    time = 5000
    const other = await store.create('Other', [])
    expect((await store.list()).map((m) => [m.title, m.files, m.entries, m.paths])).toEqual([['Other', 0, 1, []], ['Demo', 1, 7, ['main.js']]])
    await store.rename(id, 'Renamed')
    expect((await store.load(id)).meta.title).toBe('Renamed')
    await store.remove(id)
    await store.remove(other.id)
    for (const records of Object.values(await dump(factory))) expect(records).toEqual([])
    await expect(store.load(id)).rejects.toThrow(MissingDocumentError)
    await expect(store.rename(id, 'x')).rejects.toThrow(MissingDocumentError)
  })

  test('saving does not bring back a removed project, or undo a new title', async () => {
    const { factory, store, id, p } = await sample()
    p.create('d.js')
    await store.rename(id, 'New title')
    await store.save(id, p)
    expect((await store.list())[0]!.title).toBe('New title')
    p.create('e.js')
    await store.remove(id)
    await expect(store.save(id, p)).rejects.toThrow(MissingDocumentError)
    expect((await dump(factory)).packs).toEqual([])
  })

  test('cleaning up removes pieces no version uses, and nothing else', async () => {
    const { factory, store, id, p } = await sample()
    for (let i = 0; i < 5; i++) {
      p.edit(0, [{ from: 9 + i, to: 9 + i, text: 'x' }])
      await store.save(id, p)
    }
    p.seal()
    await store.save(id, p)
    expect(await store.prune(id, p)).toBe(4)
    expect(await store.prune(id, p)).toBe(0)
    expect(everything((await (await reopen(factory)).load(id)).project)).toEqual(everything(p))
  })

  test('a project travels as a file', async () => {
    const { store, id, p } = await sample()
    const json = await store.exportJson(id)
    const { id: copy } = await store.importJson(json)
    const { project: q, meta } = await store.load(copy)
    expect([copy === id, meta.title]).toEqual([false, 'Demo'])
    expect(everything(q)).toEqual(everything(p))
    await expect(store.importJson('{"format":"tte-project"}')).rejects.toThrow(CorruptDocumentError)
    await expect(store.importJson('nonsense')).rejects.toThrow('not valid JSON')
  })

  test('a Rootline file opens as a project', async () => {
    const { store } = await sample()
    const h = new History('one', { now })
    h.insert(3, ' two')
    const { id } = await store.importJson(exportHistory(h, 'Old letter'))
    const { project, meta } = await store.load(id)
    expect([meta.title, state(project), state(project, 0)]).toEqual(['Old letter', { 'Old letter.txt': 'one two' }, { 'Old letter.txt': 'one' }])
  })
})

describe('damage', () => {
  test('a damaged file loses only its own later versions', async () => {
    const { factory, id, p } = await sample()
    await change(factory, 'versions', (s) => { s.put({ doc: `${id}/0`, id: 1, junk: true }) })
    const s = await reopen(factory)
    const { project: q, report } = await s.load(id)
    expect(report).toMatchObject({ kept: 7, dropped: 0, files: [{ file: 0, path: 'main.js', kept: 1, dropped: 2 }] })
    expect(state(q, 5)).toEqual({ ...state(p, 5), 'main.js': 'let a = 1' })
    // New versions reuse the lost numbers; the old entries must not show the new text.
    q.checkout(5)
    q.edit(0, [{ from: 0, to: 0, text: 'NEW ' }])
    await s.save(id, q)
    const again = await (await reopen(factory)).load(id)
    expect(again.report.files).toEqual([])
    expect(state(again.project, 5)['main.js']).toBe('let a = 1')
    expect(state(again.project)['main.js']).toBe('NEW let a = 1')
    const { quarantine } = await dump(factory)
    expect(quarantine).toMatchObject([{ doc: id, at: time }])
    expect(JSON.stringify(quarantine)).toContain('"junk":true')
  })

  test('a file that cannot be read at all is left out, and the rest opens', async () => {
    const { factory, id, p } = await sample()
    await change(factory, 'versions', (s) => { s.delete([`${id}/0`, 0]) })
    const { project: q, report } = await (await reopen(factory)).load(id)
    expect(report.files).toMatchObject([{ file: 0, path: 'main.js', kept: 0 }])
    expect(state(q, 5)).toEqual({ 'about.md': 'Hello!', 'lib/b.js': 'b' })
    expect(state(p, 5)).toHaveProperty(['main.js'])
    const again = await (await reopen(factory)).load(id)
    expect([again.report.files, state(again.project, 5)]).toEqual([[], state(q, 5)])
  })

  test('a missing file record counts as a file that cannot be read', async () => {
    const { factory, id } = await sample()
    await change(factory, 'files', (s) => { s.delete([id, 1]) })
    const { project: q, report } = await (await reopen(factory)).load(id)
    expect(report.files).toMatchObject([{ file: 1, kept: 0 }])
    expect(state(q, 5)).toEqual({ 'main.js': 'let a = 123', 'lib/b.js': 'b' })
  })

  test('what belongs to a file without a record is set aside before it goes', async () => {
    const { factory, id } = await sample()
    const before = (await dump(factory)).packs!.filter((k) => (k as { doc: string }).doc === `${id}/1`)
    expect(before.length).toBeGreaterThan(0)
    await change(factory, 'files', (s) => { s.delete([id, 1]) })
    const s = await reopen(factory)
    await s.load(id)
    const after = await dump(factory)
    expect(after.packs!.some((k) => (k as { doc: string }).doc === `${id}/1`)).toBe(false)
    expect(after.quarantine).toHaveLength(1)
    const kept = JSON.stringify(after.quarantine)
    for (const k of before) for (const n of (k as { nodes: unknown[] }).nodes) expect(kept).toContain(JSON.stringify(n))
    expect(await s.rescued(id)).toContain('Hello!')
  })

  test('the download for emergencies holds what was set aside and what is stored now', async () => {
    const { factory, id } = await sample()
    await change(factory, 'versions', (s) => { s.put({ doc: `${id}/0`, id: 1, junk: true }) })
    const s = await reopen(factory)
    await s.load(id)
    const all = JSON.parse(await s.rescued(id)) as { setAside: unknown[]; stored: { entries: unknown[] } }
    expect([all.setAside.length, all.stored.entries.length]).toEqual([1, 7])
  })

  test('a damaged entry ends the history before it, and what is dropped is set aside', async () => {
    const { factory, id, p } = await sample()
    const db = await dump(factory)
    const entry = db.entries!.find((e) => (e as { id: number }).id === 4) as { changes: unknown[] }
    await change(factory, 'entries', (s) => { s.put({ ...entry, changes: [[2, 'other.js', 0]] }) })
    const s = await reopen(factory)
    const { project: q, report } = await s.load(id)
    expect(report).toMatchObject({ kept: 4, dropped: 3 })
    expect(report.problem).toContain('entry 4')
    expect(state(q)).toEqual(state(p, 3))
    q.create('new.js')
    await s.save(id, q)
    const again = await (await reopen(factory)).load(id)
    expect([again.report.dropped, again.project.size]).toEqual([0, 5])
    expect((await dump(factory)).quarantine).toHaveLength(1)
  })

  test('a project without a readable start is refused, not emptied', async () => {
    const { factory, id } = await sample()
    await change(factory, 'entries', (s) => { s.delete([id, 0]) })
    const before = await dump(factory)
    await expect((await reopen(factory)).load(id)).rejects.toThrow(CorruptDocumentError)
    expect(await dump(factory)).toEqual(before)
  })
})

describe('documents written by Rootline 1.0', () => {
  const old = JSON.parse(readFileSync(new URL('./fixtures/rootline-1.0.json', import.meta.url), 'utf8')) as
    Record<'docs' | 'nodes' | 'versions' | 'quarantine', { id: string }[]> & { expected: { id: string; head: number; lines: number[]; texts: string[] } }
  const { expected } = old

  async function oldDatabase() {
    const factory = new IDBFactory()
    const req = factory.open('rootline', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('docs', { keyPath: 'id' })
      req.result.createObjectStore('nodes', { keyPath: ['doc', 'id'] })
      req.result.createObjectStore('versions', { keyPath: ['doc', 'id'] })
      req.result.createObjectStore('quarantine', { autoIncrement: true }).createIndex('doc', 'doc')
    }
    const db = await got(req)
    const tx = db.transaction(['docs', 'nodes', 'versions'], 'readwrite')
    for (const s of ['docs', 'nodes', 'versions'] as const) for (const r of old[s]) tx.objectStore(s).put(r)
    await ended(tx)
    return { factory, db }
  }

  test('open as projects with every version, branch, name and bookmark', async () => {
    const { factory, db } = await oldDatabase()
    db.close()
    const s = await reopen(factory)
    expect((await s.list()).map((m) => [m.title, m.files, m.entries, m.paths])).toEqual([['Empty', 1, 1, ['Empty.txt']], ['Letter: draft/2', 1, expected.texts.length, ['Letter- draft-2.txt']]])
    const { project: p, meta } = await s.load(expected.id)
    expect(meta.title).toBe('Letter: draft/2')
    expect(Array.from({ length: p.size }, (_, id) => state(p, id))).toEqual(expected.texts.map((t) => ({ 'Letter- draft-2.txt': t })))
    expect([p.head.id, p.lines(), p.bookmarks().map((b) => b.label)]).toEqual([expected.head, expected.lines, ['first draft']])
    expect(p.lineName(expected.lines[1]!)).toBe('friendlier')
  })

  test('opening one writes nothing; the first save converts it and keeps its text records', async () => {
    const { factory, db } = await oldDatabase()
    db.close()
    const s = await reopen(factory)
    const before = await dump(factory)
    const { project: p } = await s.load(expected.id)
    expect(await dump(factory)).toEqual(before)
    p.create('second.js', 'x')
    await s.save(expected.id, p)
    const after = await dump(factory)
    expect(after.docs).toHaveLength(1)
    expect(after.nodes).toEqual(expect.arrayContaining(before.nodes!))
    expect(after.versions).toEqual(expect.arrayContaining(before.versions!))
    const { project: q } = await (await reopen(factory)).load(expected.id)
    expect(everything(q)).toEqual(everything(p))
    expect((await s.list()).map((m) => m.title).sort()).toEqual(['Empty', 'Letter: draft/2'])
    await s.remove(expected.id)
    expect((await dump(factory)).nodes).toEqual([])
  })

  test('one that was converted survives cleaning up, and one that was only opened is not touched by it', async () => {
    const { factory, db } = await oldDatabase()
    db.close()
    const s = await reopen(factory)
    const before = await dump(factory)
    const { project: p } = await s.load(expected.id)
    await s.prune(expected.id, p)
    expect(await dump(factory)).toEqual(before)
    p.edit(0, [{ from: 0, to: 0, text: 'New: ' }])
    await s.save(expected.id, p)
    await s.prune(expected.id, p)
    const { project: q } = await (await reopen(factory)).load(expected.id)
    expect(everything(q)).toEqual(everything(p))
    expect(expected.texts.map((_, id) => q.text(0, id))).toEqual(expected.texts)
  })

  test('can be renamed and removed without being opened', async () => {
    const { factory, db } = await oldDatabase()
    db.close()
    const s = await reopen(factory)
    await s.rename(expected.id, 'Other')
    expect((await s.load(expected.id)).meta.title).toBe('Other')
    await s.remove(expected.id)
    expect((await dump(factory)).versions!.every((v) => (v as { doc: string }).doc !== expected.id)).toBe(true)
  })

  test('still open as documents, as the pages do until they are replaced', async () => {
    const { factory, db } = await oldDatabase()
    db.close()
    const { history } = await (await DocumentStore.open(factory)).load(expected.id)
    expect(expected.texts.map((_, id) => history.text(id))).toEqual(expected.texts)
  })

  test('an old tab that is still open is reported, and nothing is lost', async () => {
    const { factory, db } = await oldDatabase()
    await expect(reopen(factory)).rejects.toMatchObject({ name: 'StorageBlockedError', message: expect.stringContaining('another tab') })
    // Opens wait in line, so a second new tab hears nothing at all.
    await expect(openDatabase(factory, 'rootline', 50)).rejects.toMatchObject({ name: 'StorageBlockedError', message: expect.stringContaining('did not answer') })
    expect(await got(db.transaction('nodes').objectStore('nodes').count())).toBe(old.nodes.length)
    db.close()
    const s = await reopen(factory)
    expect(await s.list()).toHaveLength(2)
    s.close()
    // The two opens that were given up must not hold the database when their turn came.
    const next = factory.open('rootline', 4)
    await expect(new Promise((ok, fail) => { next.onsuccess = () => ok('open'); next.onblocked = () => fail(new Error('blocked')) })).resolves.toBe('open')
  })
})

describe('the form of a file outside', () => {
  test('line endings and a byte-order mark are remembered, also for a page and in a file', async () => {
    time = 0
    const factory = new IDBFactory()
    const store = await ProjectStore.open(factory, 'rootline', now)
    const p = new Project([['run.bat', '@echo off\n'], ['a.js', 'x']], { now })
    p.setForm(0, { crlf: true, bom: true })
    const id = await store.add('Forms', p)
    const { project: q } = await (await reopen(factory)).load(id)
    expect([q.form(0), q.form(1)]).toEqual([{ crlf: true, bom: true }, {}])
    q.setForm(1, { crlf: true })
    const s = await reopen(factory)
    const { project: r } = await s.load(id)
    r.setForm(1, { crlf: true })
    await s.save(id, r)
    const copy = await s.importJson(await s.exportJson(id))
    expect((await s.load(copy.id)).project.form(1)).toEqual({ crlf: true })
  })
})

describe('files made to do harm', () => {
  const file = async (entries: (e: Record<string, unknown>[]) => void) => {
    const { store, id } = await sample()
    const data = JSON.parse(await store.exportJson(id)) as { entries: Record<string, unknown>[] }
    entries(data.entries)
    for (const e of data.entries) e.hash = hash53(JSON.stringify([e.id, e.parents, e.createdAt, e.kind, e.changes])) // anyone can work it out
    return { store, json: JSON.stringify(data) }
  }

  test.each(['../../evil.sh', '/etc/passwd', '', 'a/./b', 'C:\\x', 'a\u0000b'])('a path like %j is not taken over', async (path) => {
    const { store, json } = await file((e) => { (e[4]!.changes as unknown[][])[0]![1] = path })
    const { id, report } = await store.importJson(json)
    expect(report).toMatchObject({ kept: 4, dropped: 3 })
    expect((await store.load(id)).project.size).toBe(4)
  })

  test('a file with an absurd number does not make a million files', async () => {
    const { store, json } = await file((e) => { (e[4]!.changes as unknown[][])[0]![0] = 5_000_000 })
    const start = performance.now()
    await store.importJson(json).then(({ report }) => { expect(report.kept).toBe(4) })
    expect(performance.now() - start).toBeLessThan(1000)
  })

  test.each([1e300, -1e17])('a time that no calendar has (%d) ends the history there', async (at) => {
    const { store, json } = await file((e) => { e[3]!.createdAt = at })
    expect((await store.importJson(json)).report.kept).toBe(3)
  })
})

describe('packs', () => {
  type Pack = { doc: string; first: number; nodes: { id: number }[] }
  const packs = async (factory: IDBFactory) => (await dump(factory)).packs as Pack[]

  test('one save adds one record for each file, and large ones are divided', async () => {
    const { factory, store, id, p } = await sample()
    expect((await dump(factory)).nodes).toEqual([])
    const before = (await packs(factory)).length
    p.edit(0, [{ from: 0, to: 0, text: 'x'.repeat(5000) }])
    await store.save(id, p)
    expect((await packs(factory)).length).toBe(before + 1)
    const big = await store.create('Big', [['big.txt', 'word '.repeat(60_000)]])
    const own = (await packs(factory)).filter((k) => k.doc === `${big.id}/0`)
    expect(own.length).toBeGreaterThan(1)
    for (const k of own) expect(k.nodes.length).toBeLessThanOrEqual(500)
    expect((await (await reopen(factory)).load(big.id)).project.text(0)).toBe('word '.repeat(60_000))
  })

  test('cleaning up joins the small packs of many saves', async () => {
    const { factory, store, id, p } = await sample()
    for (let i = 0; i < 60; i++) {
      p.edit(0, [{ from: 0, to: 0, text: `${i} pasted;` }])
      await store.save(id, p)
    }
    const count = async () => (await packs(factory)).filter((k) => k.doc === `${id}/0`).length
    expect(await count()).toBeGreaterThan(60)
    const { project: q } = await store.load(id)
    // A save from the page while the worker still remembers the older state.
    p.edit(0, [{ from: 0, to: 0, text: 'late' }])
    await store.save(id, p)
    await store.prune(id, q)
    expect(await count()).toBeLessThan(4)
    expect(everything((await (await reopen(factory)).load(id)).project)).toEqual(everything(p))
  })

  test('a damaged pack costs only the versions that need it', async () => {
    const { factory, store, id, p } = await sample()
    p.checkout(5)
    p.edit(0, [{ from: 0, to: 0, text: 'pasted ' }])
    await store.save(id, p)
    const last = (await packs(factory)).filter((k) => k.doc === `${id}/0`).at(-1)!
    await change(factory, 'packs', (s) => { s.put({ ...last, nodes: 'junk' }) })
    const { project: q, report } = await (await reopen(factory)).load(id)
    expect(report.files).toMatchObject([{ file: 0, kept: 3, dropped: 1 }])
    expect(state(q, 5)).toEqual(state(p, 5))
  })

  test('a project written before there were packs opens, and goes on in packs', async () => {
    const { factory, id, p } = await sample()
    // As version 2 had it: every piece on its own.
    const all = await packs(factory)
    await change(factory, 'nodes', (s) => { for (const k of all) for (const n of k.nodes) s.put({ doc: k.doc, ...n }) })
    await change(factory, 'packs', (s) => { s.clear() })
    const s = await reopen(factory)
    const { project: q, report } = await s.load(id)
    expect([report.files, everything(q)]).toEqual([[], everything(p)])
    q.edit(0, [{ from: 0, to: 0, text: '/' }])
    await s.save(id, q)
    await s.prune(id, q)
    expect([(await packs(factory)).length, (await dump(factory)).nodes]).toEqual([3, []]) // one for each file
    expect(everything((await (await reopen(factory)).load(id)).project)).toEqual(everything(q))
    await s.remove(id)
    const left = await dump(factory)
    expect([left.nodes, left.packs, left.versions]).toEqual([[], [], []])
  })
})

describe('a page that keeps the project itself', () => {
  /** What the worker sends and the page rebuilds, record by record. */
  function onPage(s: ProjectStore, p: Project) {
    const sent = structuredClone(s.snapshot(p))
    const a = new ProjectAssembler(sent.files)
    for (const f of sent.files) {
      for (const n of f.batch.nodes) a.addNodes(f.file, [n])
      a.putVersions(f.file, f.batch.versions)
    }
    a.addEntries(sent.entries)
    return a.finish(sent, { now })
  }

  test('rebuilds it, writes batches, and both agree', async () => {
    const { factory, id } = await sample()
    const s = await reopen(factory)
    const { project: inWorker } = await s.load(id)
    const { project: p, writer } = onPage(s, inWorker)
    expect(everything(p)).toEqual(everything(inWorker))
    expect([p.head.id, p.lineName(6)]).toEqual([inWorker.head.id, 'no readme'])
    expect(writer.collect()).toMatchObject({ files: [], entries: [] })
    p.edit(0, [{ from: 0, to: 0, text: '/' }])
    p.create('new.js', 'n')
    const batch = structuredClone(writer.collect())
    expect([batch.files.map((f) => f.batch.versions.length), batch.entries.length]).toEqual([[1, 1], 2])
    await s.writeBatch(id, batch, projectInfo(p))
    expect(everything((await (await reopen(factory)).load(id)).project)).toEqual(everything(p))
    expect((await s.list())[0]).toMatchObject({ entries: p.size, files: 2, paths: ['main.js', 'new.js'] })
  })

  test('converts an old document with its first batch', async () => {
    const factory = new IDBFactory()
    const docs = await DocumentStore.open(factory, 'rootline', now)
    const { id, history } = await docs.create('Old', 'one', undefined)
    history.insert(3, ' two')
    await docs.save(id, history)
    const s = await reopen(factory)
    const { project: p, writer } = onPage(s, (await s.load(id)).project)
    p.edit(0, [{ from: 0, to: 0, text: '# ' }])
    await s.writeBatch(id, structuredClone(writer.collect()), projectInfo(p))
    const db = await dump(factory)
    expect([db.docs!.length, db.projects!.length, (db.files![0] as { doc: string }).doc]).toEqual([0, 1, id])
    expect(everything((await (await reopen(factory)).load(id)).project)).toEqual(everything(p))
  })

  test('a file that was lost stays lost, and the others are saved', async () => {
    const { factory, id } = await sample()
    await change(factory, 'versions', (st) => { st.delete([`${id}/0`, 0]) })
    const s = await reopen(factory)
    const { project: p, writer } = onPage(s, (await s.load(id)).project)
    p.create('again.js', 'x')
    await s.writeBatch(id, structuredClone(writer.collect()), projectInfo(p))
    const again = await (await reopen(factory)).load(id)
    expect([again.report.files, state(again.project)]).toEqual([[], { 'again.js': 'x' }])
  })

  test('what was set aside, or everything stored, can be downloaded', async () => {
    const { factory, id } = await sample()
    const s = await reopen(factory)
    expect(await s.asideCount(id)).toBe(0)
    expect(JSON.parse(await s.rescued(id))).toMatchObject({ setAside: [], stored: { entries: { length: 7 }, files: { length: 3 } } })
    await change(factory, 'versions', (st) => { st.put({ doc: `${id}/0`, id: 1, junk: true }) })
    await s.load(id)
    expect(await s.asideCount(id)).toBe(1)
    expect(await s.rescued(id)).toContain('"junk":true')
  })
})
