// One measurement in a fresh process: node --expose-gc worker.ts <size> <maxLeaf> <mode>
import { Rope } from '../src/index.ts'

const [size, maxLeaf] = process.argv.slice(2, 4).map(Number) as [number, number]
const mode = process.argv[4] as 'typing' | 'random' | 'words' | 'sameStamp'
const EDITS = 5000
// 'words' saves one version per 6 keystrokes; the other modes save every keystroke.
const PER_VERSION = mode === 'words' ? 6 : 1

let seed = 12345
const rand = (n: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
  return Math.floor((seed / 2 ** 32) * n)
}
const gc = (globalThis as { gc?: () => void }).gc!
const heap = (): number => {
  gc()
  gc()
  return process.memoryUsage().heapUsed
}
const line = 'The quick brown fox jumps over the lazy dog, again and again.\n'
const doc = line.repeat(Math.ceil(size / line.length)).slice(0, size)

/** Applies EDITS one-character edits, saving versions into `keep` when given. */
function run(start: Rope, keep?: Rope[]): Rope {
  let r = start
  let caret = r.length >> 1
  for (let i = 1; i <= EDITS; i++) {
    if (mode === 'random') caret = rand(r.length)
    // Typing has a backspace every tenth key; both modes are mostly insertions.
    const stamp = mode === 'sameStamp' ? 0 : Math.ceil(i / PER_VERSION)
    if (i % 10 === 0 && caret > 0) {
      r = r.delete(caret - 1, caret, stamp)
      caret--
    } else {
      r = r.insert(caret, 'e', stamp)
      caret++
    }
    if (keep && i % PER_VERSION === 0) keep.push(r)
  }
  return r
}

const start = Rope.from(doc, { maxLeaf })
for (let i = 0; i < 4; i++) run(start) // warm up the JIT
const t0 = performance.now()
run(start)
const editUs = ((performance.now() - t0) * 1000) / EDITS

const versions: Rope[] = []
const before = heap()
const last = run(start, versions)
const bytes = (heap() - before) / versions.length

const t1 = performance.now()
let sum = 0
for (let i = 0; i < 100_000; i++) sum += last.charAt(rand(last.length)).length
const readUs = (performance.now() - t1) / 100
const t2 = performance.now()
for (let i = 0; i < 20; i++) sum += last.toString().length
const stringMs = (performance.now() - t2) / 20

console.log(JSON.stringify({ editUs, bytes, readUs, stringMs, height: last.height, keep: versions.length + sum }))
