import 'fake-indexeddb/auto'
import { exportHistory, gunzip, gzip, History, ProjectStore } from '@rootline/core'
import { IDBFactory } from 'fake-indexeddb'
import { expect, test, vi } from 'vitest'
import { join } from '../../engine/testing.ts'
import { outside } from '../../ui/files.ts'
import { connectProjects } from './client.ts'
import { createProjectHost } from './host.ts'
import { ProjectSession } from './session.ts'

const utf8 = (s: string) => new TextEncoder().encode(s)
const until = (check: () => boolean) => vi.waitFor(() => { if (!check()) throw new Error('not yet') }, { timeout: 3000, interval: 5 })
const page = () => ({ window: new EventTarget(), document: Object.assign(new EventTarget(), { visibilityState: 'visible' }) })
function joined(factory = new IDBFactory()) {
  const store = ProjectStore.open(factory)
  return { ...join(connectProjects, (post) => createProjectHost(store, post)), store }
}
type Storage = ReturnType<typeof joined>['storage']
async function open(storage: Storage, id: string) {
  const s = ProjectSession.open(storage, id, { page: page() })
  await until(() => s.getView().phase !== 'loading')
  return s
}
const state = (s: ProjectSession, id = s.project.head.id) => Object.fromEntries(s.project.files(id).map((f) => [f.path, s.project.text(f.file, id)]))

test('a project is made, changed, saved and opened again', async () => {
  const { storage } = joined()
  const id = await storage.create('Demo', [['main.js', 'let a\r\nlet b'], ['lib/x.js', '']])
  const s = await open(storage, id)
  expect([s.getView().phase, state(s)]).toEqual(['ready', { 'main.js': 'let a\nlet b', 'lib/x.js': '' }])
  s.project.edit(0, [{ from: 0, to: 0, text: '/' }])
  s.project.rename(1, 'lib/y.js')
  s.changed()
  expect(s.getView().save).toBe('saving')
  await s.close()
  const again = await open(storage, id)
  expect([again.project.size, state(again)]).toEqual([3, { 'main.js': '/let a\nlet b', 'lib/y.js': '' }])
  expect(await storage.list()).toMatchObject([{ id, title: 'Demo', entries: 3, files: 2, paths: ['lib/y.js', 'main.js'] }])
  await again.close()
})

test('a large file arrives in pieces, whole', async () => {
  const { storage, sent } = joined()
  const text = 'x'.repeat(256 * 2500)
  const s = await open(storage, await storage.create('Big', [['big.txt', text]]))
  expect(s.project.text(0)).toBe(text)
  expect(sent.filter((m) => 'piece' in m && m.piece === 'nodes').length).toBeGreaterThan(2)
  await s.close()
})

test('only one window writes, and the next one takes over the newest state', async () => {
  const { storage } = joined()
  const id = await storage.create('Demo', [['a.js', 'one']])
  const first = await open(storage, id)
  const second = await open(storage, id)
  expect(second.getView().phase).toBe('locked')
  first.project.create('b.js', 'two')
  first.changed()
  await first.close()
  await until(() => second.getView().available)
  second.takeOver()
  await until(() => second.getView().phase === 'ready')
  expect(state(second)).toEqual({ 'a.js': 'one', 'b.js': 'two' })
  await second.close()
})

test('a project deleted elsewhere can be kept with its history', async () => {
  const { storage } = joined()
  const id = await storage.create('Demo', [['a.js', 'one']])
  const s = await open(storage, id)
  await storage.remove(id)
  s.project.create('b.js', 'two')
  s.changed()
  await s.flush()
  expect(s.getView().save).toBe('deleted')
  const copy = await open(storage, await s.saveAsCopy('Demo (copy)'))
  expect([state(copy), state(copy, 0)]).toEqual([{ 'a.js': 'one', 'b.js': 'two' }, { 'a.js': 'one' }])
  await copy.close()
  s.discard()
})

test('a project file and a Rootline file come back with their history', async () => {
  const { storage } = joined()
  const id = await storage.create('Demo', [['a.js', 'one']])
  const s = await open(storage, id)
  s.project.create('b.js', 'two')
  s.changed()
  await s.close()
  const { file, damaged } = await storage.exportFile(id)
  expect(damaged).toBe(false)
  for (const bytes of [file, utf8(await gunzip(file))]) {
    const copy = await open(storage, (await storage.importFile('Demo.tte', bytes)).id)
    expect([copy.project.size, state(copy), copy.getView().meta!.title]).toEqual([2, { 'a.js': 'one', 'b.js': 'two' }, 'Demo'])
    await copy.close()
  }
  const old = await open(storage, (await storage.importFile('x.rootline', await gzip(exportHistory(new History('words'), 'Essay')))).id)
  expect(state(old)).toEqual({ 'Essay.txt': 'words' })
  await old.close()
})

test('files become a project; what is not text is named and left out', async () => {
  const { storage } = joined()
  const { id, skipped } = await storage.importFiles('site', [
    { path: 'index.html', bytes: utf8('﻿<p>\r\n') }, { path: 'logo.png', bytes: new Uint8Array([0x89, 0x50, 0xff, 0]) }, { path: 'js/app.js', bytes: utf8('1') },
  ])
  expect(skipped).toEqual(['logo.png'])
  const s = await open(storage, id!)
  expect(state(s)).toEqual({ 'index.html': '<p>\n', 'js/app.js': '1' })
  await s.close()
  expect(await storage.importFiles('pictures', [{ path: 'logo.png', bytes: new Uint8Array([0xff, 0]) }])).toEqual({ id: null, skipped: ['logo.png'] })
  expect(await storage.list()).toHaveLength(1)
  await expect(storage.importFile('x.tte', utf8('{"a":1}'))).rejects.toMatchObject({ name: 'CorruptDocumentError' })
})

test('line endings and byte-order marks are remembered, and come back with the file', async () => {
  const { storage } = joined()
  const mark = [0xef, 0xbb, 0xbf]
  const { id } = await storage.importFiles('mixed', [
    { path: 'win.bat', bytes: new Uint8Array([...mark, ...utf8('@echo off\r\necho hi\r\n')]) }, { path: 'unix.sh', bytes: utf8('a\nb\n') }, { path: 'odd.txt', bytes: utf8('a\r\nb\nc\n') },
  ])
  const s = await open(storage, id!)
  const at = (path: string) => s.project.find(path)!
  expect(s.project.text(at('win.bat'))).toBe('@echo off\necho hi\n')
  const out = (path: string) => [...outside(s.project.text(at(path)), s.project.form(at(path)))]
  expect(out('win.bat')).toEqual([...mark, ...utf8('@echo off\r\necho hi\r\n')])
  expect(out('unix.sh')).toEqual([...utf8('a\nb\n')])
  expect(out('odd.txt')).toEqual([...utf8('a\nb\nc\n')]) // most lines end this way
  s.project.edit(at('win.bat'), [{ from: 0, to: 0, text: '\n' }])
  s.changed()
  await s.close()
  const again = await open(storage, id!)
  expect(again.project.form(again.project.find('win.bat')!)).toEqual({ crlf: true, bom: true })
  await again.close()
})

test('a missing project says so, and damage is reported', async () => {
  const { storage, store } = joined()
  expect((await open(storage, 'nope')).getView().phase).toBe('missing')
  const id = await storage.create('Demo', [['a.js', 'one'], ['b.js', 'two']])
  const tx = ((await store) as unknown as { db: IDBDatabase }).db.transaction('versions', 'readwrite')
  tx.objectStore('versions').delete([`${id}/0`, 0])
  await new Promise((ok) => { tx.oncomplete = ok })
  const s = await open(storage, id)
  expect(s.getView()).toMatchObject({ phase: 'ready', aside: 1, report: { files: [{ path: 'a.js', kept: 0 }] } })
  expect(state(s)).toEqual({ 'b.js': 'two' })
  expect(await storage.rescued(id)).toContain('"files"')
  await s.close()
})

test('when the worker stops, waiting requests fail, listeners hear of it and new requests work', async () => {
  const { storage, crash, workers } = joined()
  const id = await storage.create('Demo', [])
  let restarts = 0
  storage.onRestart(() => restarts++)
  const lost = storage.list()
  crash()
  await expect(lost).rejects.toThrow('restarted')
  expect([restarts, workers.length]).toEqual([1, 2])
  expect(await storage.list()).toMatchObject([{ id }])
})

test('a worker that never answers is given up on, and the next request tries again', async () => {
  const { storage, crash, workers } = joined()
  const lost = [storage.list()]
  for (let i = 0; i < 3; i++) crash()
  await expect(lost[0]).rejects.toThrow('restarted')
  expect(workers.length).toBe(3)
  expect(await storage.list()).toEqual([])
  expect(workers.length).toBe(4)
})

test('errors arrive with their name and message', async () => {
  const { storage } = joined()
  await expect(storage.rename('nope', 'x')).rejects.toMatchObject({ name: 'MissingDocumentError', message: 'no document nope' })
})

test('a cut-off compressed file is refused and adds nothing', async () => {
  const { storage } = joined()
  await expect(storage.importFile('x.tte', new Uint8Array([0x1f, 0x8b, 8, 0, 0]))).rejects.toMatchObject({ name: 'CorruptDocumentError' })
  expect(await storage.list()).toEqual([])
})
