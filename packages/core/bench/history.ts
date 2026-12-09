// Simulated writing through History: node --expose-gc bench/history.ts <docBytes> <keystrokes>
import { History } from '../src/index.ts'

const [size, KEYS] = process.argv.slice(2, 4).map(Number) as [number, number]
let seed = 7
const rand = (n: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
  return Math.floor((seed / 2 ** 32) * n)
}
const gc = (globalThis as { gc?: () => void }).gc!
const heap = () => (gc(), gc(), process.memoryUsage().heapUsed)
const words = 'time travel editor branch version rope tree history write draft the a of and to'.split(' ')
const line = 'The quick brown fox jumps over the lazy dog, again and again.\n'

let time = 0
const before = heap()
const h = new History(line.repeat(Math.ceil(size / line.length)).slice(0, size), { now: () => time })
const base = heap() - before

let caret = h.head.rope.length >> 1
let word = ''
const t0 = performance.now()
for (let k = 0; k < KEYS; k++) {
  time += 80 + rand(120) // 80–200 ms between keys
  if (rand(400) === 0) time += 3000 // stopping to think
  if (rand(300) === 0) caret = rand(h.head.rope.length + 1) // clicking elsewhere
  if (rand(2000) === 0) { // going back in time and writing a new branch
    h.checkout(rand(h.size))
    caret = rand(h.head.rope.length + 1)
  }
  if (rand(25) === 0 && caret > 0) {
    h.delete(caret - 1, caret)
    caret--
    continue
  }
  if (!word) word = words[rand(words.length)]! + ' '
  h.insert(caret, word[0]!)
  word = word.slice(1)
  caret++
}
const keyUs = ((performance.now() - t0) * 1000) / KEYS
const bytesPerVersion = (heap() - before - base) / (h.size - 1)

const ids = Array.from({ length: 100_000 }, () => rand(h.size))
const t1 = performance.now()
let sink = 0
for (const id of ids) sink += h.checkout(id).id
const checkoutNs = ((performance.now() - t1) * 1e6) / ids.length

const t2 = performance.now()
for (let i = 0; i < 100_000; i += 2) sink += h.lca(ids[i]!, ids[i + 1]!)
const lcaNs = ((performance.now() - t2) * 1e6) / 50_000

// The same query by walking parent pointers, to show what binary lifting saves.
const naiveLca = (a: number, b: number) => {
  while (h.version(a).depth > h.version(b).depth) a = h.parent(a)!
  while (h.version(b).depth > h.version(a).depth) b = h.parent(b)!
  while (a !== b) {
    a = h.parent(a)!
    b = h.parent(b)!
  }
  return a
}
const t4 = performance.now()
for (let i = 0; i < 2_000; i += 2) sink += naiveLca(ids[i]!, ids[i + 1]!)
const naiveLcaNs = ((performance.now() - t4) * 1e6) / 1_000

const t3 = performance.now()
for (let i = 0; i < 50; i++) sink += h.text(ids[i]!).length
const textMs = (performance.now() - t3) / 50

const depth = Math.max(...Array.from({ length: h.size }, (_, i) => h.version(i).depth))
console.log(JSON.stringify({ size, keys: KEYS, versions: h.size, keysPerVersion: KEYS / (h.size - 1), branches: h.tips().length, depth, keyUs, bytesPerVersion, checkoutNs, lcaNs, naiveLcaNs, textMs, sink: sink > 0 }))
