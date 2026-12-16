import 'fake-indexeddb/auto'
import { gunzip, HistoryAssembler, importHistory } from '@rootline/core'
import { expect, test } from 'vitest'
import type { OpenPieces } from './protocol.ts'
import { joined } from './testing.ts'

const utf8 = (s: string) => new TextEncoder().encode(s)

async function openAll(storage: ReturnType<typeof joined>['storage'], id: string) {
  const order: string[] = []
  let text = ''
  const a = new HistoryAssembler(256)
  const on: OpenPieces = {
    text(t) { text = t ?? ''; order.push('text') },
    nodes(r) { a.addNodes(r); order.push(`nodes ${r.length}`) },
    versions(r) { a.putVersions(r); order.push(`versions ${r.length}`) },
  }
  const result = await storage.open(id, on)
  return { order, text, result, ...a.finish(result.head, result.nextNodeId, result.lineNames) }
}

test('a document opens text first, then in pieces of at most 2,000 records', async () => {
  const { storage, store } = joined()
  const id = await storage.create('Essay', 'x'.repeat(256 * 2500))
  const s = await store
  const { history } = await s.load(id)
  history.insert(0, 'hello ')
  await s.save(id, history)
  const { order, text, result, history: h } = await openAll(storage, id)
  expect(order[0]).toBe('text')
  expect(order.filter((o) => o.startsWith('nodes')).map((o) => +o.split(' ')[1]!)).toEqual([2000, 2000, expect.any(Number)])
  expect(order.at(-1)).toBe('versions 2')
  expect(text).toBe(h.text())
  expect(h.text()).toBe(history.text())
  expect(result.report).toEqual({ kept: 2, dropped: 0, problem: null })
})

test('batches from the page are stored', async () => {
  const { storage } = joined()
  const id = await storage.create('Essay', 'a\r\nb\rc')
  const page = await openAll(storage, id)
  expect(page.history.text()).toBe('a\nb\nc')
  page.history.insert(0, 'z')
  await storage.write(id, page.writer.collect(), { size: 2, maxLeaf: 256, preview: 'za' })
  expect((await openAll(storage, id)).history.text()).toBe('za\nb\nc')
  expect(await storage.list()).toMatchObject([{ id, title: 'Essay', versions: 2, preview: 'za' }])
})

test('errors arrive with their name and message', async () => {
  const { storage } = joined()
  await expect(storage.rename('nope', 'x')).rejects.toMatchObject({ name: 'MissingDocumentError', message: 'no document nope' })
  await expect(openAll(storage, 'nope')).rejects.toMatchObject({ name: 'MissingDocumentError' })
})

test('a history file comes back as an equal document, and a text file becomes a new one', async () => {
  const { storage } = joined()
  const id = await storage.create('Essay', 'words')
  const { file, dropped } = await storage.exportFile(id)
  expect(dropped).toBe(0)
  expect(importHistory(await gunzip(file)).title).toBe('Essay')
  for (const [name, bytes] of [['a.rootline', file], ['a.json', utf8(await gunzip(file))]] as const) {
    const copy = await storage.importFile(name, bytes)
    expect((await openAll(storage, copy.id)).history.text()).toBe('words')
  }
  const { id: text } = await storage.importFile('My notes.txt', utf8('﻿one\r\ntwo'))
  const opened = await openAll(storage, text)
  expect([opened.result.meta.title, opened.history.text()]).toEqual(['My notes', 'one\ntwo'])
})

test.each([
  ['a picture', 'x.txt', new Uint8Array([0x89, 0x50, 0xff, 0x00])],
  ['text with null characters', 'x.txt', utf8('a\0b')],
  ['a cut-off compressed file', 'x.rootline', new Uint8Array([0x1f, 0x8b, 8, 0, 0])],
  ['another program\'s JSON', 'x.json', utf8('{"a":1}')],
])('%s is refused and adds nothing', async (_what, name, bytes) => {
  const { storage } = joined()
  await expect(storage.importFile(name, bytes)).rejects.toMatchObject({ name: 'CorruptDocumentError' })
  expect(await storage.list()).toEqual([])
})

test('damage is reported, and what was set aside can be downloaded', async () => {
  const { storage, store } = joined()
  const id = await storage.create('Essay', 'words')
  const s = await store
  const { history } = await s.load(id)
  history.insert(0, 'more ')
  await s.save(id, history)
  const db = (s as unknown as { db: IDBDatabase }).db
  const tx = db.transaction('versions', 'readwrite')
  tx.objectStore('versions').put({ doc: id, id: 1, parents: 'broken' })
  await new Promise((ok) => { tx.oncomplete = ok })
  const { result } = await openAll(storage, id)
  expect(result.report).toMatchObject({ kept: 1, dropped: 1 })
  expect(JSON.parse(await storage.rescued(id))).toMatchObject([{ versions: [{ id: 1, parents: 'broken' }] }])
})

test('when the worker stops, waiting requests fail, listeners hear of it and new requests work', async () => {
  const { storage, crash, workers } = joined()
  const id = await storage.create('Essay')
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
