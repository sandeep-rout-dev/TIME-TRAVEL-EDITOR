// Phase 3: structural diff vs Myers, time search vs scanning every version, merge and blame.
// node --expose-gc bench/phase3.ts <docBytes> <keystrokes>
import { diff, History, myers, planMerge, timeSearch } from '../src/index.ts'

const [size, KEYS] = process.argv.slice(2, 4).map(Number) as [number, number]
let seed = 11
const rand = (n: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
  return Math.floor((seed / 2 ** 32) * n)
}
const words = 'time travel editor branch version rope tree history write draft the a of and to'.split(' ')
const line = 'The quick brown fox jumps over the lazy dog, again and again.\n'

// Same simulated writer as bench/history.ts.
let time = 0
const h = new History(line.repeat(Math.ceil(size / line.length)).slice(0, size), { now: () => time })
let caret = h.head.rope.length >> 1
let word = ''
for (let k = 0; k < KEYS; k++) {
  time += 80 + rand(120)
  if (rand(400) === 0) time += 3000
  if (rand(300) === 0) caret = rand(h.head.rope.length + 1)
  if (rand(2000) === 0) {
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
h.seal()
const ms = (f: () => void, reps = 1) => {
  const t = performance.now()
  for (let i = 0; i < reps; i++) f()
  return (performance.now() - t) / reps
}
const cost = (cs: { aFrom: number; aTo: number; bFrom: number; bTo: number }[]) => cs.reduce((t, c) => t + c.aTo - c.aFrom + c.bTo - c.bFrom, 0)
const out: Record<string, unknown> = { size, versions: h.size, branches: h.tips().length }

// 1. Parent → child (what scrubbing the timeline does), 200 random versions.
const kids = Array.from({ length: 200 }, () => 1 + rand(h.size - 1))
let sTotal = 0, mTotal = 0, sCost = 0, mCost = 0, visited = 0
for (const id of kids) {
  const p = h.parent(id)!
  const stats = { visited: 0 }
  let s: ReturnType<typeof diff> = []
  sTotal += ms(() => { s = diff(h, p, id, { granularity: 'char', stats }) })
  visited += stats.visited
  const a = h.text(p).split(''), b = h.text(id).split('')
  let m: ReturnType<typeof myers> = []
  mTotal += ms(() => { m = myers(a, b) })
  sCost += cost(s)
  mCost += cost(m!)
}
out.parentChild = { structuralMs: sTotal / 200, myersMs: mTotal / 200, nodesVisited: visited / 200, editsStructural: sCost, editsMyers: mCost }

// 2. Random pairs, often on different branches. Myers gets the same 5000-edit cap the diff uses.
const pairs = Array.from({ length: 40 }, () => [rand(h.size), rand(h.size)] as const)
sTotal = 0; mTotal = 0; sCost = 0; mCost = 0
let gaveUp = 0
for (const [x, y] of pairs) {
  let s: ReturnType<typeof diff> = []
  sTotal += ms(() => { s = diff(h, x, y, { granularity: 'char' }) })
  const a = h.text(x).split(''), b = h.text(y).split('')
  let m: ReturnType<typeof myers> = null
  mTotal += ms(() => { m = myers(a, b, 5000) })
  if (!m) gaveUp++
  else {
    sCost += cost(s)
    mCost += cost(m)
  }
}
out.randomPairs = { structuralMs: sTotal / 40, myersMs: mTotal / 40, myersGaveUp: gaveUp, editsStructural: sCost, editsMyers: mCost }

// 3. Search every version: incremental vs scanning each version's full text.
for (const q of ['quick brown', 'rope tree']) {
  let fast: Int32Array = new Int32Array()
  const incMs = ms(() => { fast = timeSearch(h, q).counts })
  const naiveMs = ms(() => {
    for (let id = 0; id < h.size; id++) {
      const t = h.text(id)
      let n = 0
      for (let i = t.indexOf(q); i !== -1; i = t.indexOf(q, i + 1)) n++
      if (n !== fast[id]) throw new Error(`mismatch at ${id}`)
    }
  })
  out[`search "${q}"`] = { incrementalMs: incMs, naiveMs, events: timeSearch(h, q).events.length }
}

// 4. Merge planning between branch tips, and blame of a whole version.
const tips = h.tips()
out.planMergeMs = ms(() => planMerge(h, tips[0]!, tips.at(-1)!), 20)
out.blameWholeDocMs = ms(() => h.blame(h.head.id), 20)
out.blameSpans = h.blame(h.head.id).length
console.log(JSON.stringify(out, null, 1))
