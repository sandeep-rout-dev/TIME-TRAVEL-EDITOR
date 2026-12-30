// TTE stage 2: a project of many files. node --expose-gc bench/project.ts <files> <keystrokes>
// Times the engine and the codec, which is what runs in the page. No screen and no IndexedDB.
import { loadProject, Project, ProjectWriter } from '../src/index.ts'

const [FILES, KEYS] = process.argv.slice(2, 4).map(Number) as [number, number]
let seed = 7
const rand = (n: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
  return Math.floor((seed / 2 ** 32) * n)
}
const line = (i: number) => `  const value${i} = compute(input[${i}], options) // step ${i}\n`
const text = Array.from({ length: 140 }, (_, i) => line(i)).join('') // about 8 KB
const names = Array.from({ length: FILES }, (_, i): [string, string] => [`src/part${i % 12}/file${i}.js`, text])
const ms = (f: () => unknown) => { const t = performance.now(); f(); return performance.now() - t }
const heap = () => { globalThis.gc!(); globalThis.gc!(); return process.memoryUsage().heapUsed }
const spread = (xs: number[]) => {
  xs.sort((a, b) => a - b)
  const at = (q: number) => Number(xs[Math.min(xs.length - 1, Math.floor(q * xs.length))]!.toFixed(4))
  return { median: at(0.5), p99: at(0.99), max: at(1) }
}

let time = 0
const p = new Project(names, { now: () => time })
const word = 'return value + 1; '
let file = 0
let caret = 0
const type = (n: number, timings?: number[]) => {
  for (let k = 0; k < n; k++) {
    time += 80 + rand(120)
    if (rand(60) === 0) file = rand(FILES)
    if (rand(40) === 0) { time += 3000; caret = rand(8000) }
    if (rand(3000) === 0) { p.checkout(rand(p.size)); caret = 0 }
    if (rand(1500) === 0) p.rename(file, `src/part${rand(12)}/renamed${k}.js`)
    const at = Math.min(caret, p.rope(file).length)
    const edit = () => p.edit(file, rand(20) === 0 && at > 0 ? [{ from: at - 1, to: at, text: '' }] : [{ from: at, to: at, text: word[k % word.length]! }])
    if (timings) timings.push(ms(edit))
    else edit()
    caret = at + 1
  }
}
const empty = heap()
type(KEYS)
p.seal()
const out: Record<string, unknown> = { files: FILES, keystrokes: KEYS, entries: p.size, bytesPerEntry: Math.round((heap() - empty) / p.size) }
const keys: number[] = []
type(3000, keys)
p.seal()
out.keyMs = spread(keys)

// One step of a drag: the file list, what differs from now, and the text of the open file.
const now = p.size - 1
let sink = 0
const step = (id: number, open: number) => {
  sink += p.files(id).length + p.compare(id, now).length
  if (p.version(id).tree.get(open)) sink += p.text(open, id).length
}
const drag: number[] = []
for (let id = now; id > Math.max(0, now - 4000); id--) drag.push(ms(() => step(id, 3)))
out.dragStepMs = spread(drag)
const jumps: number[] = []
for (let i = 0; i < 2000; i++) { const id = rand(p.size); jumps.push(ms(() => step(id, 3))) }
out.jumpMs = spread(jumps)
const all: number[] = []
for (let i = 0; i < 300; i++) { const id = rand(p.size); all.push(ms(() => { for (const f of p.files(id)) sink += p.text(f.file, id).length })) }
out.everyFilesTextMs = spread(all)

const w = new ProjectWriter(p)
let batch = w.collect()
out.fullSaveMs = Number(ms(() => { batch = new ProjectWriter(p).collect() }).toFixed(1))
w.confirm(w.collect())
const saves: number[] = []
for (let i = 0; i < 200; i++) { type(5); saves.push(ms(() => { batch = w.collect(); w.confirm(batch) })) }
out.autosaveMs = spread(saves)
const full = new ProjectWriter(p).collect()
out.storedMB = Number((JSON.stringify(full).length / 1e6).toFixed(1))
const files = full.files.map(({ file: id, maxLeaf, batch: b }) => ({ id, maxLeaf, nodes: b.nodes, versions: b.versions }))
out.loadMs = Number(ms(() => loadProject({ files, entries: full.entries, head: full.head })).toFixed(0))
if (sink < 0) console.log(sink)
console.log(JSON.stringify(out))
