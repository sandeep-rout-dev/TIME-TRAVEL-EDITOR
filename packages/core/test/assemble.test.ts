// The page receives a document from the storage worker in pieces and sends changes back as batches.
import 'fake-indexeddb/auto'
import fc from 'fast-check'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { describe, expect, test, vi } from 'vitest'
import { diff, DocumentStore, History, HistoryAssembler, HistoryWriter, loadHistory, type SaveBatch } from '../src/index.ts'
import { nodeSet } from './invariants.ts'
import { play, scenario } from './scenario.ts'

const info = (h: History) => ({ size: h.size, maxLeaf: h.maxLeaf, preview: h.text().slice(0, 120) })

function assemble(b: SaveBatch, maxLeaf: number, piece: number) {
  const a = new HistoryAssembler(maxLeaf)
  for (let i = 0; i < b.nodes.length; i += piece) a.addNodes(structuredClone(b.nodes.slice(i, i + piece)))
  for (let i = 0; i < b.versions.length; i += piece) a.putVersions(structuredClone(b.versions.slice(i, i + piece)))
  return a.finish(b.head, b.nextNodeId, b.lineNames)
}

function expectSame(a: History, b: History) {
  expect(a.size).toBe(b.size)
  expect(a.head.id).toBe(b.head.id)
  expect([...a.lineNames]).toEqual([...b.lineNames])
  for (let id = 0; id < b.size; id++) {
    const { rope: ra, sealed: _a, ...va } = a.version(id)
    const { rope: rb, sealed: _b, ...vb } = b.version(id)
    expect(va).toEqual(vb)
    expect(ra.toString()).toBe(rb.toString())
    expect(a.blame(id)).toEqual(b.blame(id))
    expect(a.lineOf(id)).toBe(b.lineOf(id))
  }
}

async function stored(text = 'the quick brown fox', maxLeaf = 4) {
  const factory = new IDBFactory()
  const store = await DocumentStore.open(factory)
  const { id } = await store.create('Title', text, maxLeaf)
  const loaded = await store.load(id)
  const page = assemble(store.snapshot(loaded.history), maxLeaf, 3)
  return { factory, store, id, loaded, page }
}

describe('assembling in pieces', () => {
  test('any piece size gives the same history, still sharing nodes', () => {
    fc.assert(fc.property(scenario, fc.constantFrom(1, 7, 1000), (s, piece) => {
      const h = play(s)
      h.nameLine(0, 'Draft')
      const first = new HistoryWriter(h).collect()
      const { history, writer } = loadHistory({ ...first, maxLeaf: 4 })
      const snap = writer.snapshot()
      expect(snap.nodes.map((n) => n.id)).toEqual(snap.nodes.map((n) => n.id).sort((a, b) => a - b))
      const built = assemble(snap, 4, piece).history
      expectSame(built, h)
      for (let id = 1; id < h.size; id++) {
        const shared = (x: History) => [...nodeSet(x.version(id).rope.root)].filter((n) => nodeSet(x.version(x.parent(id)!).rope.root).has(n)).length
        expect(shared(built)).toBe(shared(history))
        expect(diff(built, built.parent(id)!, id)).toEqual(diff(h, h.parent(id)!, id))
      }
    }), { numRuns: 100 })
  })

  test('a version sent again replaces the earlier one', () => {
    const h = new History('a', { now: () => 0 })
    h.insert(1, 'b')
    const w = new HistoryWriter(h)
    const one = w.collect()
    w.confirm(one)
    h.insert(2, 'c')
    const two = w.collect()
    const a = new HistoryAssembler(256)
    for (const b of [one, two]) {
      a.addNodes(b.nodes)
      a.putVersions(b.versions)
    }
    expectSame(a.finish(two.head, two.nextNodeId).history, h)
  })

  test('an empty document can be assembled', () => {
    const b = new HistoryWriter(new History('')).collect()
    expect(assemble(b, 256, 10).history.text()).toBe('')
  })

  test('pieces that do not fit together are refused', () => {
    const h = new History('abcdefgh', { maxLeaf: 4 })
    const b = new HistoryWriter(h).collect()
    expect(() => new HistoryAssembler(4).addNodes(b.nodes.slice(-1))).toThrow('missing')
    expect(() => new HistoryAssembler(4).putVersions(b.versions)).toThrow('missing')
    expect(() => new HistoryAssembler(4).finish(0, 0)).toThrow('no versions')
  })
})

describe('writing batches from the page', () => {
  test('several rounds of edits are stored exactly', async () => {
    const { store, id, page } = await stored()
    expect(page.writer.collect()).toMatchObject({ nodes: [], versions: [] }) // nothing to save yet
    for (let round = 0; round < 3; round++) {
      const h = page.history
      h.insert(h.head.rope.length, ` r${round}`)
      h.checkout(0)
      h.insert(0, `branch${round} `)
      h.nameLine(h.lines().at(-1)!, `Line ${round}`)
      const b = page.writer.collect()
      await store.writeBatch(id, b, info(h))
      page.writer.confirm(b)
      expect(page.writer.collect().nodes).toEqual([])
      expectSame((await store.load(id)).history, h)
    }
    expect((await store.list())[0]).toMatchObject({ title: 'Title', versions: page.history.size, preview: page.history.text() })
  })

  test('a failed batch changes nothing and is collected again', async () => {
    const { store, id, page } = await stored()
    page.history.insert(0, 'new ')
    const b = page.writer.collect()
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('disk full') })
    await expect(store.writeBatch(id, b, info(page.history))).rejects.toThrow('disk full')
    spy.mockRestore()
    expect((await store.load(id)).history.size).toBe(1)
    const again = page.writer.collect()
    expect(again).toEqual(b)
    await store.writeBatch(id, again, info(page.history))
    expectSame((await store.load(id)).history, page.history)
  })

  test('a rename at the same time is kept, and a removed document stays removed', async () => {
    const { store, id, page } = await stored()
    page.history.insert(0, 'x')
    await Promise.all([store.rename(id, 'New title'), store.writeBatch(id, page.writer.collect(), info(page.history))])
    expect((await store.list())[0]!.title).toBe('New title')
    await store.remove(id)
    await expect(store.writeBatch(id, page.writer.collect(), info(page.history))).rejects.toThrow('no document')
    expect(await store.list()).toEqual([])
  })
})

describe('pruning', () => {
  test('removes only nodes nothing uses, also when a batch lands after loading', async () => {
    const factory = new IDBFactory()
    const store = await DocumentStore.open(factory)
    const { id, history } = await store.create('t', 'start ', 4)
    for (const c of 'typing') {
      history.insert(history.head.rope.length, c)
      await store.save(id, history) // saving an open version again leaves unused nodes behind
    }
    const loaded = await store.load(id)
    const page = assemble(store.snapshot(loaded.history), 4, 5)
    page.history.insert(0, 'later ')
    const b = page.writer.collect()
    await store.writeBatch(id, b, info(page.history))
    page.writer.confirm(b)
    expect(await store.prune(id, loaded.history)).toBeGreaterThan(0)
    expect(await store.prune(id, loaded.history)).toBe(0)
    page.history.insert(0, 'and more ')
    await store.writeBatch(id, page.writer.collect(), info(page.history))
    const end = await store.load(id)
    expect(end.report.dropped).toBe(0)
    expectSame(end.history, page.history)
  })
})

describe('found by review', () => {
  test('node ids are never reused, so a late prune cannot delete newer writing', async () => {
    const { store, id } = await stored('abcdef')
    const h = (await store.load(id)).history
    // Backspacing to nothing, saved at each step, leaves unused nodes with the highest ids.
    for (let n = 6; n > 0; n--) { h.delete(n - 1, n); await store.save(id, h) }
    expect([h.size, h.text()]).toEqual([2, ''])
    const one = await store.load(id)
    const two = await store.load(id)
    await store.prune(id, one.history)
    const three = await store.load(id)
    const page = assemble(store.snapshot(three.history), 4, 5)
    page.history.insert(0, 'precious writing that must survive')
    const b = page.writer.collect()
    await store.writeBatch(id, b, info(page.history))
    await store.prune(id, two.history)
    const end = await store.load(id)
    expect(end.report.dropped).toBe(0)
    expectSame(end.history, page.history)
  })

  test('after damage, the stored summary matches what was kept', async () => {
    const { store, id, loaded } = await stored()
    loaded.history.insert(0, 'a ')
    loaded.history.insert(0, 'b ')
    await store.save(id, loaded.history)
    const tx = (store as unknown as { db: IDBDatabase }).db.transaction('versions', 'readwrite')
    tx.objectStore('versions').put({ doc: id, id: 2, parents: 'broken' })
    await new Promise((ok) => { tx.oncomplete = ok })
    const seen: unknown[] = []
    await store.load(id, (text, meta) => seen.push(text, meta.maxLeaf))
    expect(seen).toEqual([null, 4]) // called even when the text cannot be read
    expect((await store.list())[0]).toMatchObject({ head: 1, versions: 2 })
    expect(await store.asideCount(id)).toBe(1)
    await store.load(id, (text) => seen.push(text))
    expect(seen.at(-1)).toBe('a the quick brown fox')
  })
})
