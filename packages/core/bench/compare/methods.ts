/**
 * Four ways to keep every version of a text. Each is written as well as it simply can be:
 * the point is to compare ideas, not a good method with a careless one.
 */
import { diff, History, myers, type TextChange, timeSearch } from '../../src/index.ts'
import { tokenize } from '../../src/diff.ts'
import type { Change } from '../../src/index.ts'

export interface Method {
  start(text: string): void
  /** Makes the next version from `parent`. */
  edit(parent: number, change: TextChange): void
  open(version: number): string
  compare(a: number, b: number): Change[]
  /** How often `query` occurs in each version, in version order. */
  count(query: string): number[]
}

/**
 * A string that shares no memory with any other. JavaScript engines often keep the result of
 * joining or slicing strings as a pointer to the old ones, which would quietly turn "full
 * copies" into shared ones. Joining two halves and then reading a letter makes the engine write
 * out one new text, about five times faster than going through JSON.
 */
export function own(s: string): string {
  const half = s.length >> 1
  const copy = s.slice(0, half) + s.slice(half)
  letter ^= copy.charCodeAt(half)
  return copy
}
let letter = 0 // used, so the reading is not optimised away

const countIn = (text: string, q: string) => {
  let n = 0
  for (let i = text.indexOf(q); i !== -1; i = text.indexOf(q, i + 1)) n++
  return n
}

/** Word by word, like Rootline's own comparison, but on the two whole texts. */
export function wordDiff(a: string, b: string): Change[] {
  // Common ends need no tokens: what most simple tools do first.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  while (start > 0 && /[\p{L}\p{M}\p{N}_]/u.test(a[start - 1]!)) start-- // back to the start of the word
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  while (end > 0 && /[\p{L}\p{M}\p{N}_]/u.test(a[a.length - end]!)) end--
  const [ma, mb] = [a.slice(start, a.length - end), b.slice(start, b.length - end)]
  const [ta, tb] = [tokenize(ma, 'word'), tokenize(mb, 'word')]
  const hunks = myers(ta, tb, 5000)
  if (!hunks) return ma || mb ? [{ aFrom: start, aTo: a.length - end, bFrom: start, bTo: b.length - end }] : []
  const offsets = (tokens: string[]) => {
    const o = [start]
    for (const t of tokens) o.push(o.at(-1)! + t.length)
    return o
  }
  const [oa, ob] = [offsets(ta), offsets(tb)]
  return hunks.map((h) => ({ aFrom: oa[h.aFrom]!, aTo: oa[h.aTo]!, bFrom: ob[h.bFrom]!, bTo: ob[h.bTo]! }))
}

const apply = (s: string, c: TextChange) => s.slice(0, c.from) + c.text + s.slice(c.to)

/** Rootline: a persistent rope, as shipped. */
function ours(): Method {
  let h: History
  return {
    start(text) { h = new History(text, { now: () => 0 }) },
    edit(parent, change) {
      if (h.head.id !== parent) h.checkout(parent)
      h.apply([change])
      h.seal() // one version per step, as the trace says
    },
    open: (v) => h.text(v),
    compare: (a, b) => diff(h, a, b),
    count: (q) => [...timeSearch(h, q).counts],
  }
}

/** A full, separate copy of the text for every version. */
function copies(): Method {
  const texts: string[] = []
  return {
    start(text) { texts.push(own(text)) },
    edit(parent, change) { texts.push(own(apply(texts[parent]!, change))) },
    open: (v) => texts[v]!,
    compare: (a, b) => wordDiff(texts[a]!, texts[b]!),
    count: (q) => texts.map((t) => countIn(t, q)),
  }
}

interface Stored { parent: number; from: number; removed: string; added: string; depth: number; copy?: string }

/**
 * The first text, then what each version changed. With `every`, a version whose distance from
 * the start is a multiple of it also keeps a full copy, so a replay is never longer than that.
 */
function changes(every = Infinity): () => Method {
  return () => {
    const versions: Stored[] = []
    /** The newest version's text, kept ready: writing continues from it most of the time. */
    let ready = { version: 0, text: '' }
    const open = (v: number): string => {
      if (v === ready.version) return ready.text
      const path: Stored[] = []
      let at = versions[v]!
      for (; at.copy === undefined; at = versions[at.parent]!) path.push(at)
      let text = at.copy
      for (const s of path.reverse()) text = text.slice(0, s.from) + s.added + text.slice(s.from + s.removed.length)
      return text
    }
    return {
      start(text) {
        versions.push({ parent: -1, from: 0, removed: '', added: '', depth: 0, copy: own(text) })
        ready = { version: 0, text: versions[0]!.copy! }
      },
      edit(parent, change) {
        const before = open(parent)
        const text = own(apply(before, change))
        const depth = versions[parent]!.depth + 1
        versions.push({ parent, from: change.from, removed: own(before.slice(change.from, change.to)), added: own(change.text), depth, ...(depth % every === 0 && { copy: text }) })
        ready = { version: versions.length - 1, text }
      },
      open,
      compare: (a, b) => wordDiff(open(a), open(b)),
      count(q) {
        // One pass in version order, counting again only around each edit, as Rootline does.
        // A text is kept only while a later version still needs it.
        const waiting = new Uint32Array(versions.length)
        for (const s of versions) if (s.parent >= 0) waiting[s.parent]!++
        const texts = new Map<number, string>()
        const counts: number[] = []
        versions.forEach((s, v) => {
          if (s.parent < 0) {
            texts.set(v, s.copy!)
            counts.push(countIn(s.copy!, q))
            return
          }
          const base = texts.get(s.parent)!
          const text = s.copy ?? base.slice(0, s.from) + s.added + base.slice(s.from + s.removed.length)
          const near = Math.max(0, s.from - q.length + 1)
          const was = countIn(base.slice(near, s.from + s.removed.length + q.length - 1), q)
          const is = countIn(text.slice(near, s.from + s.added.length + q.length - 1), q)
          counts.push(counts[s.parent]! - was + is)
          if (--waiting[s.parent]! === 0) texts.delete(s.parent)
          if (waiting[v]! > 0) texts.set(v, text)
        })
        return counts
      },
    }
  }
}

export const METHODS = { ours, copies, changes: changes(), changes100: changes(100) } satisfies Record<string, () => Method>
export type MethodName = keyof typeof METHODS
