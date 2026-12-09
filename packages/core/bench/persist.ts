// Phase 4: save/load cost and file sizes. node --expose-gc bench/persist.ts <docBytes> <keystrokes>
// Times the codec (what runs in the page). IndexedDB itself is timed with an in-memory fake
// here, so its numbers are not browser numbers; Phase 6 measures in a real browser.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { DocumentStore, exportHistory, gzip, History, HistoryWriter, importHistory, loadHistory } from '../src/index.ts'

const [size, KEYS] = process.argv.slice(2, 4).map(Number) as [number, number]
let seed = 5
const rand = (n: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
  return Math.floor((seed / 2 ** 32) * n)
}
const words = 'time travel editor branch version rope tree history write draft the a of and to'.split(' ')
const line = 'The quick brown fox jumps over the lazy dog, again and again.\n'
let time = 0
const h = new History(line.repeat(Math.ceil(size / line.length)).slice(0, size), { now: () => time })
let caret = h.head.rope.length >> 1
let word = ''
const type = (n: number) => {
  for (let k = 0; k < n; k++) {
    time += 80 + rand(120)
    if (rand(400) === 0) time += 3000
    if (rand(300) === 0) caret = rand(h.head.rope.length + 1)
    if (rand(2000) === 0) { h.checkout(rand(h.size)); caret = rand(h.head.rope.length + 1) }
    if (rand(25) === 0 && caret > 0) { h.delete(caret - 1, caret); caret--; continue }
    if (!word) word = words[rand(words.length)]! + ' '
    h.insert(caret, word[0]!)
    word = word.slice(1)
    caret++
  }
}
type(KEYS)
h.seal()
const ms = (f: () => unknown) => { const t = performance.now(); f(); return performance.now() - t }
const out: Record<string, unknown> = { size, versions: h.size }

// Full save: every node once.
const w = new HistoryWriter(h)
let batch = w.collect()
out.fullSaveCollectMs = ms(() => { batch = new HistoryWriter(h).collect() })
w.confirm(w.collect())
out.nodesStored = batch.nodes.length
const json = JSON.stringify({ nodes: batch.nodes, versions: batch.versions })
out.storedMB = json.length / 1e6
out.naiveSnapshotsMB = (h.size * size) / 1e6

// Incremental saves: autosave after every 10 keystrokes, 200 times.
let nodes = 0, total = 0
for (let i = 0; i < 200; i++) {
  type(10)
  total += ms(() => { const b = w.collect(); nodes += b.nodes.length; w.confirm(b) })
}
out.incrementalSave = { msEach: total / 200, nodesEach: nodes / 200 }

// Load with full validation (hashes, balance, stamps).
const final = new HistoryWriter(h).collect()
out.loadMs = ms(() => loadHistory({ nodes: final.nodes, versions: final.versions, head: final.head, maxLeaf: h.maxLeaf }))

// Export file sizes.
let file = ''
out.exportMs = ms(() => { file = exportHistory(h, 'bench') })
out.exportMB = file.length / 1e6
const t = performance.now()
const gz = await gzip(file)
out.gzipMs = performance.now() - t
out.exportGzipMB = gz.length / 1e6
out.importMs = ms(() => importHistory(file))

// End to end through the store (in-memory fake IndexedDB).
const store = await DocumentStore.open(new IDBFactory())
const { id, history: doc } = await store.create('bench', line.repeat(Math.ceil(size / line.length)).slice(0, size))
let t0 = performance.now()
for (let i = 0; i < 50; i++) {
  doc.insert(doc.head.rope.length >> 1, 'word ')
  await store.save(id, doc)
}
out.fakeIdbSaveMs = (performance.now() - t0) / 50
console.log(JSON.stringify(out, null, 1))
