import 'fake-indexeddb/auto' // IndexedDB globals (IDBKeyRange…) for Node
import fc from 'fast-check'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { describe, expect, test, vi } from 'vitest'
import {
  CorruptDocumentError, diff, DocumentStore, hash53, exportHistory, gunzip, gzip, headText, History, HistoryWriter,
  importHistory, loadHistory, MissingDocumentError, type NodeRecord, type SaveBatch, type VersionRecord,
} from '../src/index.ts'
import { nodeSet } from './invariants.ts'
import { frac, pick, play, scenario } from './scenario.ts'

/** Saves everything in one batch and loads it back, as a fresh page load would. */
function roundTrip(h: History, maxLeaf = 4) {
  const batch = new HistoryWriter(h).collect()
  return loadHistory({ nodes: batch.nodes, versions: batch.versions, head: batch.head, maxLeaf })
}

describe('codec', () => {
  test('round-trips every version: text, parents, labels, times, origins and birth stamps', () => {
    fc.assert(fc.property(scenario, frac, (s, x) => {
      const h = play(s)
      h.bookmark(pick(h, x), 'kept')
      const { history: g, report } = roundTrip(h)
      expect(report).toEqual({ kept: h.size, dropped: 0, problem: null })
      expect([g.size, g.head.id]).toEqual([h.size, h.head.id])
      for (let id = 0; id < h.size; id++) {
        const [a, b] = [h.version(id), g.version(id)]
        expect([b.parents, b.createdAt, b.updatedAt, b.label, b.summary, b.depth, b.sealed])
          .toEqual([a.parents, a.createdAt, a.updatedAt, a.label, a.summary, a.depth, true])
        expect(g.text(id)).toBe(h.text(id))
        expect(b.rope.origins()).toEqual(a.rope.origins())
      }
    }), { numRuns: 200 })
  })

  test('sharing survives the trip: versions still share nodes, and diff still skips them', () => {
    fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
      const h = play(s)
      const { history: g } = roundTrip(h)
      const [a, b] = [pick(h, x), pick(h, y)]
      const shared = (k: History) => {
        const na = nodeSet(k.version(a).rope.root)
        return [...nodeSet(k.version(b).rope.root)].filter((n) => na.has(n)).length
      }
      expect(shared(g)).toBe(shared(h))
      expect(diff(g, a, b)).toEqual(diff(h, a, b))
    }), { numRuns: 200 })
  })

  test('a loaded history keeps working: editing, branching and merging continue', () => {
    let t = 0
    const h = new History('one two', { now: () => t, maxLeaf: 4 })
    h.insert(7, ' three'); h.seal()
    const { history: g } = roundTrip(h)
    g.checkout(0)
    g.insert(0, 'zero ')
    expect(g.head.id).toBe(2)
    expect(g.text(g.merge(2, 1).id)).toBe('zero one two three')
  })

  test('saving again writes only what changed', () => {
    const h = new History('x'.repeat(4096), { now: () => 0, maxLeaf: 16 })
    const w = new HistoryWriter(h)
    const first = w.collect()
    w.confirm(first)
    expect(first.nodes.length).toBe(511) // 256 leaves + 255 branches, each once
    expect(w.collect().nodes).toEqual([])
    const before = nodeSet(h.head.rope.root)
    h.insert(2000, 'y')
    const second = w.collect()
    const added = [...nodeSet(h.head.rope.root)].filter((n) => !before.has(n)).length
    expect(second.versions.map((v) => v.id)).toEqual([1])
    expect(second.nodes.length).toBe(added) // exactly the new nodes
    expect(added).toBeLessThan(3 * h.head.rope.height)
  })

  test('a batch that was never confirmed is collected again in full', () => {
    const h = new History('abc', { now: () => 0 })
    const w = new HistoryWriter(h)
    const lost = w.collect() // the write failed, so confirm() was never called
    expect(w.collect()).toEqual(lost)
  })

  test('changing a label rewrites only that version record', () => {
    const h = new History('abc', { now: () => 0 })
    h.insert(3, 'd'); h.seal()
    const w = new HistoryWriter(h)
    w.confirm(w.collect())
    h.bookmark(0, 'start')
    const b = w.collect()
    expect([b.nodes.length, b.versions.map((v) => [v.id, v.label])]).toEqual([0, [[0, 'start']]])
  })

  test('the writer of a loaded history knows what is already stored', () => {
    const h = new History('abc def', { now: () => 0, maxLeaf: 4 })
    const { writer } = roundTrip(h)
    expect(writer.collect().nodes).toEqual([])
  })
})

describe('damaged data', () => {
  const sample = () => {
    let t = 0
    const h = new History('the cat sat on the mat', { now: () => t++, maxLeaf: 4 })
    for (let i = 0; i < 6; i++) { h.insert(0, `w${i} `); h.seal() }
    return { h, batch: new HistoryWriter(h).collect() }
  }
  const load = (b: SaveBatch, nodes: unknown[] = b.nodes, versions: unknown[] = b.versions) =>
    loadHistory({ nodes, versions, head: b.head, maxLeaf: 4 })

  test('a missing node drops the first version that needs it, and everything after', () => {
    const { h, batch } = sample()
    const root3 = batch.versions[3]!.root!
    const r = load(batch, batch.nodes.filter((n) => n.id !== root3))
    expect(r.report.kept).toBe(3)
    expect(r.report.dropped).toBe(4)
    expect(r.report.problem).toMatch(/version 3/)
    for (let id = 0; id < 3; id++) expect(r.history.text(id)).toBe(h.text(id))
    expect(r.history.head.id).toBe(2)
  })

  /** Damages only nodes first created by the last version, so versions 0–5 stay readable. */
  const lastOnly = (b: SaveBatch, damage: (n: NodeRecord) => unknown, kind: 'leaf' | 'branch') =>
    b.nodes.map((n) => (n.birth === 6 && (kind === 'leaf') === (n.text !== undefined) ? damage(n) : n))

  test.each([
    ['wrong text type', (n: NodeRecord) => ({ ...n, text: 42 })],
    ['oversized leaf', (n: NodeRecord) => ({ ...n, text: 'xxxxxxxxxx', runs: [0, 10] })],
    ['runs do not cover text', (n: NodeRecord) => ({ ...n, runs: [0, 1] })],
    ['stamp from the future', (n: NodeRecord) => ({ ...n, birth: 999 })],
    ['changed text of the same length', (n: NodeRecord) => ({ ...n, text: n.text!.replace(/./, (c) => (c === 'x' ? 'y' : 'x')) })],
  ])('%s is detected', (_name, damage) => {
    const { batch } = sample()
    const r = load(batch, lastOnly(batch, damage, 'leaf'))
    expect([r.report.kept, r.report.problem === null]).toEqual([6, false])
  })

  /**
   * Recomputes every hash so damaged records look internally consistent, as if written by a
   * buggy app. Only the structural checks can catch these.
   */
  const rehash = (b: SaveBatch, nodes: NodeRecord[]) => {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const hashOf = (id: number): number => {
      const n = byId.get(id)!
      n.hash = n.text !== undefined
        ? hash53(`L${n.birth}|${n.runs!.join(',')}|${n.text}`)
        : hash53(`B${n.birth}|${hashOf(n.left!)}|${hashOf(n.right!)}`)
      return n.hash
    }
    const versions = b.versions.map((v) => ({ ...v, rootHash: v.root === null ? 0 : hashOf(v.root) }))
    return load(b, nodes, versions)
  }

  test('the hashes are checked node by node, and the message says which node', () => {
    const { batch } = sample()
    const leaf = batch.nodes.find((n) => n.birth === 6 && n.text !== undefined)!
    const r = load(batch, batch.nodes.map((n) => (n === leaf ? { ...n, text: n.text!.replace(/./, '#') } : n)))
    expect(r.report.problem).toMatch(new RegExp(`node ${leaf.id} fails its integrity check`))
  })

  test('a changed stamp on a branch is caught by the hash', () => {
    const { batch } = sample()
    const r = load(batch, lastOnly(batch, (n) => ({ ...n, birth: 5 }), 'branch'))
    expect([r.report.kept, r.report.problem === null]).toEqual([6, false])
  })

  test.each([
    ['oversized leaf', (n: NodeRecord) => (n.text !== undefined ? { ...n, text: 'xxxxxxxxxx', runs: [6, 10] } : n)],
    ['runs do not cover text', (n: NodeRecord) => (n.text !== undefined ? { ...n, runs: [6, 1] } : n)],
    ['stamp from the future', (n: NodeRecord) => ({ ...n, birth: 999 })],
  ])('with consistent hashes, %s is still detected', (_name, damage) => {
    const { batch } = sample()
    const nodes = batch.nodes.map((n) => (n.birth === 6 ? (damage(n) as NodeRecord) : { ...n }))
    const r = rehash(batch, nodes)
    expect([r.report.kept, r.report.problem === null]).toEqual([6, false])
  })

  test('with consistent hashes, an unbalanced tree is still detected', () => {
    const { batch } = sample()
    // Make the newest root's left child a lone leaf while its right side stays deep.
    const root = batch.nodes.find((n) => n.id === batch.versions[6]!.root)!
    const deep = (id: number): number => { const n = batch.nodes.find((x) => x.id === id)!; return n.text !== undefined ? 0 : 1 + Math.max(deep(n.left!), deep(n.right!)) }
    const leaf = batch.nodes.find((n) => n.text !== undefined)!
    const nodes = batch.nodes.map((n) => (n.id === root.id ? { ...n, left: leaf.id } : { ...n }))
    expect(deep(root.right!)).toBeGreaterThan(1)
    const r = rehash(batch, nodes)
    expect(r.report.problem).toMatch(/unbalanced/)
  })

  test('cycles, unbalanced trees and swapped children are detected', () => {
    const { batch } = sample()
    const leaf = batch.nodes.find((n) => n.text !== undefined)!
    for (const damage of [(n: NodeRecord) => ({ ...n, left: n.id }), (n: NodeRecord) => ({ ...n, left: leaf.id }), (n: NodeRecord) => ({ ...n, left: n.right, right: n.left })]) {
      const r = load(batch, lastOnly(batch, damage, 'branch'))
      expect([r.report.kept, r.report.problem === null]).toEqual([6, false])
    }
  })

  test('bad version records are detected', () => {
    const { batch } = sample()
    const bad: [string, (v: VersionRecord) => unknown][] = [
      ['parent in the future', (v) => ({ ...v, parents: [v.id + 1] })],
      ['missing parent', (v) => ({ ...v, parents: [] })],
      ['not an object', () => 'junk'],
      ['root swapped to another valid node', (v) => ({ ...v, root: batch.versions[2]!.root })],
    ]
    for (const [, damage] of bad) {
      const versions = batch.versions.map((v) => (v.id === 4 ? damage(v) : v))
      expect(load(batch, undefined, versions).report.kept).toBe(4)
    }
  })

  test('if even the first version is unreadable, loading fails clearly', () => {
    const { batch } = sample()
    expect(() => load(batch, [], batch.versions)).toThrow(CorruptDocumentError)
    expect(() => load(batch, batch.nodes, [])).toThrow(CorruptDocumentError)
  })

  test('random damage never crashes the loader, and what it keeps is correct', () => {
    const { h, batch } = sample()
    const junk = fc.oneof(fc.constant(undefined), fc.constant(null), fc.integer(), fc.string(), fc.constant(-1), fc.constant([]))
    const anyNode = fc.nat(batch.nodes.length - 1).map((j) => batch.nodes[j]!.id)
    fc.assert(fc.property(fc.nat(batch.nodes.length - 1), fc.constantFrom('id', 'birth', 'text', 'runs', 'left', 'right', 'hash'), fc.oneof(junk, anyNode), (i, field, value) => {
      const nodes = batch.nodes.map((n, j) => (j === i ? { ...n, [field]: value } : n))
      let r
      try {
        r = load(batch, nodes)
      } catch (e) {
        expect(e).toBeInstanceOf(CorruptDocumentError)
        return
      }
      for (let id = 0; id < r.report.kept; id++) expect(r.history.text(id)).toBe(h.text(id))
    }), { numRuns: 500 })
  })
})

describe('export and import', () => {
  test('a file round-trips, compressed or not', async () => {
    const h = play({ start: 'hello world', steps: [{ kind: 'type', at: 0.5, text: 'ab' }, { kind: 'checkout', at: 0 }, { kind: 'type', at: 1, text: 'c' }] })
    const json = exportHistory(h, 'My essay')
    const back = importHistory(await gunzip(await gzip(json)))
    expect([back.title, back.history.size, back.history.text(2)]).toEqual(['My essay', h.size, h.text(2)])
    expect(JSON.parse(json).format).toBe('rootline-history')
  })
  test('a file that is not ours is refused', () => {
    expect(() => importHistory('{"format":"something-else"}')).toThrow(CorruptDocumentError)
    expect(() => importHistory('not json')).toThrow(CorruptDocumentError)
    const real = JSON.parse(exportHistory(new History('abc'), 'x'))
    expect(() => importHistory(JSON.stringify({ ...real, format: 'other-app' }))).toThrow(CorruptDocumentError)
  })
})

describe('DocumentStore (IndexedDB)', () => {
  const fresh = () => DocumentStore.open(new IDBFactory())

  test('create, save, list and reload documents', async () => {
    const factory = new IDBFactory()
    const store = await DocumentStore.open(factory)
    const { id, history } = await store.create('Essay', 'hello')
    history.insert(5, ' world')
    expect(await store.save(id, history)).toEqual({ nodes: 1, versions: 1 })
    await store.create('Notes')
    store.close()
    const again = await DocumentStore.open(factory)
    const list = await again.list()
    expect(list.map((d) => d.title).sort()).toEqual(['Essay', 'Notes'])
    const { history: h2, report } = await again.load(id)
    expect([h2.text(), h2.size, report.dropped]).toEqual(['hello world', 2, 0])
    expect(list.find((d) => d.id === id)).toMatchObject({ head: 1, versions: 2, preview: 'hello world' })
  })

  test('documents are kept apart', async () => {
    const store = await fresh()
    const a = await store.create('A', 'aaa')
    const b = await store.create('B', 'bbb')
    a.history.insert(0, 'x')
    await store.save(a.id, a.history)
    expect((await store.load(b.id)).history.text()).toBe('bbb')
  })

  test('a save that fails when committing is retried in full', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', 'abc')
    history.insert(3, 'd')
    // Every request is accepted, then the whole transaction aborts, as a full disk would.
    const put = IDBObjectStore.prototype.put
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      const req = put.apply(this, args as Parameters<typeof put>)
      const tx = this.transaction
      queueMicrotask(() => { try { tx.abort() } catch { /* already finished */ } })
      return req
    })
    await expect(store.save(id, history)).rejects.toThrow()
    spy.mockRestore()
    await store.save(id, history)
    expect((await store.load(id)).history.text()).toBe('abcd')
  })

  test('renaming during a save keeps the new name', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Old', 'a')
    history.insert(1, 'b')
    await Promise.all([store.save(id, history), store.rename(id, 'New')])
    expect((await store.list()).map((d) => [d.title, d.preview])).toEqual([['New', 'ab']])
  })

  test('removing during a save does not bring the document back', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', 'a')
    history.insert(1, 'b')
    const saving = store.save(id, history)
    await store.remove(id)
    await saving
    expect(await store.list()).toEqual([])
    await expect(store.save(id, history)).rejects.toThrow(RangeError)
    expect(await store.list()).toEqual([])
  })

  test('overlapping saves while typing lose nothing', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', 'start '.repeat(20), 8)
    const saves: Promise<unknown>[] = []
    for (let i = 0; i < 60; i++) {
      history.insert((i * 37) % history.head.rope.length, `w${i}`)
      saves.push(store.save(id, history))
      if (i % 9 === 0) await saves.at(-1)
    }
    await Promise.all(saves)
    const { history: back, report } = await store.load(id)
    expect([back.size, report.dropped]).toEqual([history.size, 0])
    for (let v = 0; v < history.size; v++) expect(back.text(v)).toBe(history.text(v))
  })

  test('remove deletes every record of the document', async () => {
    const factory = new IDBFactory()
    const store = await DocumentStore.open(factory)
    const { id, history } = await store.create('Doc', 'abc def ghi', 4)
    history.insert(0, 'x')
    await store.save(id, history)
    await store.remove(id)
    const db = await new Promise<IDBDatabase>((ok) => { const r = factory.open('rootline'); r.onsuccess = () => ok(r.result) })
    const count = (name: string) => new Promise<number>((ok) => { const r = db.transaction(name).objectStore(name).count(); r.onsuccess = () => ok(r.result) })
    expect([await count('nodes'), await count('versions'), await count('docs')]).toEqual([0, 0, 0])
    db.close()
  })

  test('saving one loaded copy never uses the writer of another copy', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', 'abc')
    await store.load(id) // a second copy, as if another view opened it
    history.insert(3, 'd')
    await store.save(id, history)
    expect((await store.load(id)).history.text()).toBe('abcd')
  })

  test('after recovering from damage, dropped versions never come back', async () => {
    const factory = new IDBFactory()
    const store = await DocumentStore.open(factory)
    const { id, history } = await store.create('Doc', 'abc', 4)
    for (const w of ['d', 'e', 'f', 'g']) { history.insert(history.head.rope.length, w); history.seal() }
    await store.save(id, history) // versions 0–4
    // Damage version 2's record directly in the database.
    const db = await new Promise<IDBDatabase>((ok) => { const r = factory.open('rootline'); r.onsuccess = () => ok(r.result) })
    await new Promise((ok) => { const tx = db.transaction('versions', 'readwrite'); tx.objectStore('versions').put({ doc: id, id: 2, junk: true }); tx.oncomplete = ok })
    db.close()
    const first = await store.load(id)
    expect([first.report.kept, first.report.dropped]).toEqual([2, 3])
    first.history.insert(0, 'X') // becomes the new version 2
    first.history.seal()
    await store.save(id, first.history)
    const again = await store.load(id)
    expect([again.history.size, again.report.dropped, again.history.text()]).toEqual([3, 0, 'Xabcd'])
    const q = await store.quarantined(id)
    expect(q.map((r) => r.versions.length)).toEqual([3]) // versions 2, 3 and 4 were set aside, not lost
    await store.remove(id)
    expect(await store.quarantined(id)).toEqual([])
  })

  test('rename and remove', async () => {
    const store = await fresh()
    const { id } = await store.create('Old')
    await store.rename(id, 'New')
    expect((await store.list())[0]!.title).toBe('New')
    await store.remove(id)
    expect(await store.list()).toEqual([])
    await expect(store.load(id)).rejects.toThrow(RangeError)
  })

  test('a failed save leaves the stored document as it was, and is retried in full', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', 'abc')
    history.insert(3, 'd')
    history.bookmark(0, 'start')
    // Make the database refuse the second record of the next save, after the first was written.
    const put = IDBObjectStore.prototype.put
    let calls = 0
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (++calls === 2) throw new DOMException('disk full', 'QuotaExceededError')
      return put.apply(this, args as Parameters<typeof put>)
    })
    await expect(store.save(id, history)).rejects.toThrow('disk full')
    spy.mockRestore()
    expect(await store.compact(id)).toBe(0) // nothing half-written was left behind
    const before = await store.load(id)
    expect([before.history.size, before.history.version(0).label]).toEqual([1, undefined])
    await store.save(id, history)
    const after = await store.load(id)
    expect([after.history.text(), after.history.version(0).label]).toEqual(['abcd', 'start'])
  })

  test('compact removes nodes no version uses any more', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', '')
    // Saving while a version is still open stores roots that later saves replace.
    for (const ch of 'hello') {
      history.insert(history.head.rope.length, ch)
      await store.save(id, history)
    }
    expect(await store.compact(id)).toBeGreaterThan(0)
    expect(await store.compact(id)).toBe(0)
    expect((await store.load(id)).history.text()).toBe('hello')
  })

  test('export from the store and import as a new document', async () => {
    const store = await fresh()
    const { id, history } = await store.create('Doc', 'abc')
    history.insert(3, 'd')
    await store.save(id, history)
    const copy = await store.importJson(await store.exportJson(id))
    expect(copy.id).not.toBe(id)
    const { history: h, meta } = await store.load(copy.id)
    expect([h.text(), h.size, meta.title]).toEqual(['abcd', 2, 'Doc'])
  })
})

test('line names are saved with the document, also when nothing else changed', async () => {
  const store = await DocumentStore.open(new IDBFactory(), 'names')
  const { id, history } = await store.create('t', 'a')
  history.insert(1, 'b ')
  history.checkout(0)
  history.insert(1, 'c ')
  await store.save(id, history)
  history.nameLine(2, 'Other ending')
  await store.save(id, history)
  expect([...(await store.load(id)).history.lineNames]).toEqual([[2, 'Other ending']])
})

describe('what the website needs from loading', () => {
  test('the current text arrives before the rest is validated', async () => {
    const store = await DocumentStore.open(new IDBFactory(), 'early')
    const { id, history } = await store.create('t', 'one two three', 4)
    history.insert(0, 'zero ')
    await store.save(id, history)
    const seen: string[] = []
    const loaded = await store.load(id, (text, meta) => seen.push(`${meta.title}: ${text}`))
    expect(seen).toEqual(['t: zero one two three'])
    expect(loaded.history.text()).toBe('zero one two three')
  })

  test('damage never makes the early text crash or hang', () => {
    fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
      const b = new HistoryWriter(play(s)).collect()
      expect(headText(b)).toBe(play(s).text(b.head))
      const branches = b.nodes.filter((n) => n.left !== undefined)
      if (branches.length === 0) return
      const broken = branches[Math.floor(x * (branches.length - 0.001))]!
      broken.left = b.nodes[Math.floor(y * (b.nodes.length - 0.001))]!.id // may point at itself or a parent
      const text = headText(b)
      expect(text === null || typeof text === 'string').toBe(true)
      expect(headText({ ...b, nodes: [] }) ?? '').toBe('')
      expect(headText({ ...b, head: 999 })).toBe(null)
    }), { numRuns: 100 })
  })

  test('a missing document has its own error', async () => {
    const store = await DocumentStore.open(new IDBFactory(), 'missing')
    await expect(store.load('nope')).rejects.toBeInstanceOf(MissingDocumentError)
    await expect(store.rename('nope', 'x')).rejects.toBeInstanceOf(MissingDocumentError)
  })

  test('raw records can be read without understanding them', async () => {
    const store = await DocumentStore.open(new IDBFactory(), 'raw')
    const { id } = await store.create('t', 'hello')
    const raw = await store.rawRecords(id)
    expect(raw.versions).toHaveLength(1)
    expect(raw.nodes).toMatchObject([{ text: 'hello' }])
  })
})
