/**
 * Writing to replay through every method. A trace is a starting text and a list of edits, each
 * made to a given earlier version. The same seed always gives the same trace.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { TextChange } from '../../src/index.ts'

export interface Step { parent: number; change: TextChange }
export interface Trace { name: string; start: string; steps: Step[] }

const ESSAY = readFileSync(new URL('./essay.txt', import.meta.url), 'utf8')
const SENTENCES = ESSAY.match(/[^.!?\n]+[.!?]+\s*/g)!.map((s) => s.trimStart()).filter((s) => s.length > 20)
const WORDS = ESSAY.split(/\s+/).filter(Boolean)
const LETTERS = [...'etaoinshrdlucmfwypvbgk']

function random(seed: number) {
  let s = seed % 2147483647 || 1
  const next = (n: number) => (s = (s * 48271) % 2147483647) % n
  return { int: next, chance: (one: number) => next(one) === 0, pick: <T>(xs: readonly T[]) => xs[next(xs.length)]! }
}

/** The essay, repeated as needed, cut to `size` characters. */
const opening = (size: number) => ESSAY.repeat(Math.ceil(size / ESSAY.length) + 1).slice(0, size)

/** Keeps the length of every version, and where the writer is, so that every edit is valid. */
function writer(size: number) {
  const lengths = [size]
  const steps: Step[] = []
  let at = size
  let current = 0
  return {
    steps,
    get at() { return at },
    set at(x: number) { at = Math.max(0, Math.min(x, lengths[current]!)) },
    get length() { return lengths[current]! },
    get versions() { return lengths.length },
    edit(from: number, to: number, text: string) {
      if (to === from && text === '') return
      steps.push({ parent: current, change: { from, to, text } })
      lengths.push(lengths[current]! - (to - from) + text.length)
      current = lengths.length - 1
      at = from + text.length
    },
    /** Goes back to an earlier version, as a writer does before starting a branch. */
    back(version: number) {
      current = version
      at = Math.min(at, lengths[version]!)
    },
  }
}

/**
 * Someone writing: a word per version, as Rootline groups them, with typing mistakes put
 * right, rewritten and removed sentences, paragraphs moved, a click somewhere else now and
 * then, and once in a while a return to an earlier version to try something else.
 */
export function essayTrace(size: number, versions: number, seed = 1): Trace {
  const r = random(seed)
  const w = writer(size)
  let word = r.int(WORDS.length)
  while (w.versions < versions) {
    const roll = r.int(1000)
    if (roll < 3 && w.versions > 10) w.back(w.versions - 2 - r.int(Math.min(w.versions - 2, 400)))
    else if (roll < 30) w.at = r.int(w.length + 1) // a click elsewhere
    if (roll < 60 && roll >= 30) {
      // a typing mistake, then put right
      w.edit(w.at, w.at, r.pick(LETTERS))
      if (w.versions < versions) w.edit(w.at - 1, w.at, '')
    } else if (roll < 85 && w.length > 200) {
      // a sentence rewritten
      const from = r.int(w.length - 150)
      w.edit(from, from + 30 + r.int(100), r.pick(SENTENCES))
    } else if (roll < 95 && w.length > 200) {
      const from = r.int(w.length - 150)
      w.edit(from, from + 20 + r.int(120), '') // removed
    } else if (roll < 100 && w.length > 2000) {
      // a paragraph moved: cut, then put elsewhere
      const from = r.int(w.length - 600)
      const moved = ESSAY.slice(r.int(ESSAY.length - 600)).slice(0, 200 + r.int(400))
      w.edit(from, from + moved.length, '')
      const to = r.int(w.length + 1)
      if (w.versions < versions) w.edit(to, to, moved)
    } else {
      w.edit(w.at, w.at, `${WORDS[word++ % WORDS.length]} `)
    }
  }
  return { name: 'essay', start: opening(size), steps: w.steps }
}

/** Small edits all over the text: the hardest case for sharing. */
export function scatteredTrace(size: number, versions: number, seed = 1): Trace {
  const r = random(seed)
  const w = writer(size)
  while (w.versions < versions) {
    if (r.chance(300) && w.versions > 10) w.back(w.versions - 2 - r.int(Math.min(w.versions - 2, 400)))
    const at = r.int(w.length + 1)
    if (r.int(3) === 0 && w.length > 10) w.edit(at, Math.min(w.length, at + 1 + r.int(10)), '')
    else w.edit(at, at, `${r.pick(WORDS)} `)
  }
  return { name: 'scattered', start: opening(size), steps: w.steps }
}

/** node bench/compare/traces.ts <trace> <size> <versions> <seed> prints one as JSON, for measure.ts. */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, ...numbers] = process.argv.slice(2)
  const make = { essay: essayTrace, scattered: scatteredTrace }[name!]
  if (!make) throw new Error(`unknown trace: ${name}`)
  const [size, versions, seed] = numbers.map(Number) as [number, number, number]
  process.stdout.write(JSON.stringify(make(size, versions, seed)))
}
