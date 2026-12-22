/**
 * One measurement, in a fresh process:
 *   node --expose-gc bench/compare/measure.ts <method> <trace> <size> <versions> <seed>
 * Prints one line of JSON. Everything is timed after the program has warmed up on other data.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createGzip } from 'node:zlib'
import { exportHistory, History } from '../../src/index.ts'
import { METHODS, type Method, type MethodName } from './methods.ts'
import { letters } from './stats.ts'
import type { Trace } from './traces.ts'

const [name, traceName, size, versions, seed] = [process.argv[2] as MethodName, process.argv[3]!, ...process.argv.slice(4, 7).map(Number)] as [MethodName, string, number, number, number]
const gc = (globalThis as { gc?: () => void }).gc!
/**
 * Memory in use once nothing more can be freed. Code and caches that are no longer used go only
 * after several collections, and large buffers only when the event loop gets a turn. Freed between
 * two readings, they would be taken off the method's bill.
 */
const memory = async () => {
  let low = Infinity
  for (let same = 0; same < 8; same++) {
    gc()
    await new Promise((turn) => setImmediate(turn))
    const m = process.memoryUsage()
    const used = m.heapUsed + m.external // external includes array buffers
    if (used < low - 2000) [low, same] = [used, 0]
  }
  return low
}
const now = () => performance.now()
let random = seed
const pick = (n: number) => (random = (random * 48271) % 2147483647) % n

/** A fixed small task. Its time tells how fast the machine is right now. */
function calibrate(): number {
  const t = now()
  const xs = Array.from({ length: 300_000 }, (_, i) => (i * 7919) % 100_003)
  xs.sort((a, b) => a - b)
  return now() - t
}

function build(m: Method, t: Trace) {
  m.start(t.start)
  for (const s of t.steps) m.edit(s.parent, s.change)
}

/** Times `act` on `items` until all are done or `budget` ms have passed. Median ms, and how many. */
function timeEach<T>(items: readonly T[], act: (x: T) => unknown, budget: number) {
  const times: number[] = []
  const end = now() + budget
  for (const x of items) {
    const t = now()
    act(x)
    times.push(now() - t)
    if (now() > end) break
  }
  times.sort((a, b) => a - b)
  return { ms: times[times.length >> 1]!, done: times.length, of: items.length }
}

/**
 * A trace, made by another process. Made here, its drafts would still be in memory when the
 * build starts and be freed during it, which would hide megabytes of what the method holds.
 */
function writing(size: number, versions: number, seed: number): Trace {
  return JSON.parse(execFileSync(process.execPath, ['--no-warnings', fileURLToPath(new URL('./traces.ts', import.meta.url)), traceName, String(size), String(versions), String(seed)], { encoding: 'utf8', maxBuffer: 1e8 })) as Trace
}

// Warm up on a small document, so the first measurements are not of code still being optimised.
for (let i = 0; i < 3; i++) {
  const w = METHODS[name]()
  build(w, writing(2000, 300, 99 + i))
  for (let v = 0; v < 300; v += 7) w.open(v)
  w.compare(3, 290)
  w.count('the ')
}

const calibration = median3(calibrate)
const trace = writing(size, versions, seed)
const before = await memory()
const m = METHODS[name]()
const t0 = now()
build(m, trace)
const editUs = ((now() - t0) * 1000) / trace.steps.length
const bytes = (await memory()) - before
if (bytes < letters(name, trace)) throw new Error(`${name} cannot hold ${letters(name, trace)} letters in ${bytes} bytes: the memory reading is wrong`)

const randomVersions = Array.from({ length: 200 }, () => pick(versions))
const open = timeEach(randomVersions, (v) => m.open(v), 8000)
const openNewest = timeEach(Array.from({ length: 50 }, () => versions - 1), (v) => m.open(v), 5000)
const pairs = Array.from({ length: 60 }, () => [pick(versions), pick(versions)] as const)
const compare = timeEach(pairs, ([a, b]) => m.compare(a, b), 8000)
const t1 = now()
const counts = m.count('the ')
const searchMs = now() - t1

// The answers every method must agree on: some texts, a comparison and the search.
const hash = createHash('sha256')
for (const v of [0, versions - 1, ...randomVersions.slice(0, 10)]) hash.update(`${v}:${m.open(v)}\n`)
hash.update(counts.join(','))
const answer = hash.digest('hex').slice(0, 16)

console.log(JSON.stringify({ calibration, editUs, bytes, openMs: open.ms, opened: open.done, openNewestMs: openNewest.ms, compareMs: compare.ms, compared: compare.done, searchMs, file: await fileSize(m), answer }))

function median3(f: () => number) {
  return [f(), f(), f()].sort((a, b) => a - b)[1]!
}

/**
 * The whole history as one file, plain and compressed as one stream, in bytes: the same for
 * every method, and what Rootline's own download is. Written in parts, because the file of a
 * long history can be longer than one string may be.
 */
async function fileSize(method: Method): Promise<{ plain: number; packed: number }> {
  if (name === 'ours') {
    const h = new History(trace.start, { now: () => 0 })
    for (const s of trace.steps) {
      if (h.head.id !== s.parent) h.checkout(s.parent)
      h.apply([s.change])
      h.seal()
    }
    return pack([exportHistory(h, 'benchmark')])
  }
  // The simple methods would store their texts and changes as they are.
  const parts: Iterable<string> = name === 'copies'
    ? (function* () { for (let v = 0; v < versions; v++) yield JSON.stringify(method.open(v)) })()
    : [JSON.stringify(trace.start), ...trace.steps.map((s) => JSON.stringify([s.parent, s.change.from, s.change.to, s.change.text])), ...(name === 'changes100' ? copiesEvery100() : [])]
  return pack(parts)
}

async function pack(parts: Iterable<string>): Promise<{ plain: number; packed: number }> {
  const zip = createGzip()
  let plain = 0
  let packed = 0
  zip.on('data', (b: Buffer) => { packed += b.length })
  const done = new Promise((ok) => zip.on('end', ok))
  for (const part of parts) {
    plain += Buffer.byteLength(part) + 1
    if (!zip.write(`${part},`)) await new Promise((ok) => zip.once('drain', ok))
  }
  zip.end()
  await done
  return { plain, packed }
}

function copiesEvery100(): string[] {
  const depth = [0]
  const out: string[] = []
  trace.steps.forEach((s, i) => {
    depth.push(depth[s.parent]! + 1)
    if (depth[i + 1]! % 100 === 0) out.push(JSON.stringify(m.open(i + 1)))
  })
  return out
}
