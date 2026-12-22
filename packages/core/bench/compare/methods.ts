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
 * out one new text, several times faster than going through JSON.
 */
export function own(s: string): string {
  const half = s.length >> 1
  return flat(s.slice(0, half) + s.slice(half))
}
function flat(joined: string): string {
  if (joined) letter ^= joined.charCodeAt(joined.length - 1)
  return joined
}
let letter = 0 // used, so the reading is not optimised away

/** `s` after a change, as a text of its own. A join is written out once; a bare cut would share. */
function edited(s: string, { from, to, text }: TextChange): string {
  const parts = [s.slice(0, from), text, s.slice(to)].filter(Boolean)
  return parts.length > 1 ? flat(parts.join('')) : own(parts[0] ?? '')
}

const countIn = (text: string, q: string) => {
  let n = 0
  for (let i = text.indexOf(q); i !== -1; i = text.indexOf(q, i + 1)) n++
  return n
}

const WORD_CHAR = /[\p{L}\p{M}\p{N}_]/u

/** How many letters two texts share at the start, looking at blocks before single letters. */
function sharedStart(a: string, b: string): number {
  const most = Math.min(a.length, b.length)
  let n = 0
  while (n + 4096 <= most && a.slice(n, n + 4096) === b.slice(n, n + 4096)) n += 4096
  while (n < most && a[n] === b[n]) n++
  return n
}
function sharedEnd(a: string, b: string, most: number): number {
  let n = 0
  while (n + 4096 <= most && a.slice(a.length - n - 4096, a.length - n) === b.slice(b.length - n - 4096, b.length - n)) n += 4096
  while (n < most && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}

/** Compares token by token. Past `limit` differences the whole stretch counts as changed. */
function tokenDiff(a: string, b: string, split: (s: string) => string[], limit: number, aAt: number, bAt: number): Change[] {
  const [ta, tb] = [split(a), split(b)]
  const hunks = myers(ta, tb, limit)
  if (!hunks) return [{ aFrom: aAt, aTo: aAt + a.length, bFrom: bAt, bTo: bAt + b.length }]
  const offsets = (tokens: string[], at: number) => {
    const o = [at]
    for (const t of tokens) o.push((at += t.length))
    return o
  }
  const [oa, ob] = [offsets(ta, aAt), offsets(tb, bAt)]
  return hunks.map((h) => ({ aFrom: oa[h.aFrom]!, aTo: oa[h.aTo]!, bFrom: ob[h.bFrom]!, bTo: ob[h.bTo]! }))
}

/** Two whole texts, as diff tools do it: skip the shared ends, compare lines, then words within changed lines. */
export function wordDiff(a: string, b: string): Change[] {
  let start = sharedStart(a, b)
  while (start > 0 && WORD_CHAR.test(a[start - 1]!)) start-- // back to the start of the word
  let end = sharedEnd(a, b, Math.min(a.length, b.length) - start)
  while (end > 0 && WORD_CHAR.test(a[a.length - end]!)) end--
  const [ma, mb] = [a.slice(start, a.length - end), b.slice(start, b.length - end)]
  if (!ma && !mb) return []
  return tokenDiff(ma, mb, (s) => s.match(/[^\n]*\n|[^\n]+/g) ?? [], 5000, start, start)
    .flatMap((c) => tokenDiff(a.slice(c.aFrom, c.aTo), b.slice(c.bFrom, c.bTo), (s) => tokenize(s, 'word'), 5000, c.aFrom, c.bFrom))
}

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
    edit(parent, change) { texts.push(edited(texts[parent]!, change)) },
    open: (v) => texts[v]!,
    compare: (a, b) => wordDiff(texts[a]!, texts[b]!),
    count: (q) => texts.map((t) => countIn(t, q)),
  }
}

/**
 * A text that is changed in place: a gap buffer, as simple editors use. The gap sits where the
 * last change was, so changes near each other move few letters. One byte per letter while the
 * text allows it.
 */
class Working {
  private bytes!: Buffer
  private gap = 0
  private end = 0 // of the gap
  private wide = false
  constructor(text: string) { this.load(text) }

  private load(text: string, room = 0) {
    this.wide ||= WIDE.test(text)
    this.gap = 0
    this.end = 1024 + (text.length >> 4) + room
    this.bytes = Buffer.allocUnsafeSlow((this.end + text.length) * this.unit)
    this.bytes.write(text, this.end * this.unit, this.code)
  }
  private get unit() { return this.wide ? 2 : 1 }
  private get code() { return this.wide ? 'ucs2' as const : 'latin1' as const }
  private move(at: number) {
    const [u, room] = [this.unit, this.end - this.gap]
    if (at < this.gap) this.bytes.copyWithin((at + room) * u, at * u, this.gap * u)
    else this.bytes.copyWithin(this.gap * u, this.end * u, (at + room) * u)
    this.gap = at
    this.end = at + room
  }
  get length() { return this.bytes.length / this.unit - (this.end - this.gap) }
  replace(from: number, cut: number, text: string) {
    this.move(from)
    this.end += cut
    if (text.length > this.end - this.gap || (!this.wide && WIDE.test(text))) {
      const now = this.text()
      this.wide ||= WIDE.test(text)
      this.load(now, text.length)
      this.move(from)
    }
    this.bytes.write(text, this.gap * this.unit, this.code)
    this.gap += text.length
  }
  slice(from: number, to: number): string {
    const read = (a: number, b: number) => (b > a ? this.bytes.toString(this.code, a * this.unit, b * this.unit) : '')
    const room = this.end - this.gap
    return read(from, Math.min(to, this.gap)) + read(Math.max(from, this.gap) + room, to + room)
  }
  text(): string {
    this.move(this.length)
    return this.slice(0, this.length)
  }
  clone(): Working {
    const w = Object.assign(Object.create(Working.prototype) as Working, this)
    w.bytes = Buffer.allocUnsafeSlow(this.bytes.length)
    this.bytes.copy(w.bytes)
    return w
  }
}
const WIDE = /[^\x00-\xff]/

interface Stored { parent: number; from: number; removed: string; added: string; depth: number; copy?: string }

/**
 * An undo log: the first text, and what each version removed and added. The newest version is kept
 * ready to edit. Any other is reached by undoing and redoing in place, from the newest or from a
 * stored text, whichever is nearer. With `every`, a version whose distance from the start is a
 * multiple of it also keeps a full copy, so the way is never longer than that.
 */
function changes(every = Infinity): () => Method {
  return () => {
    const versions: Stored[] = []
    let newest: Working
    /** Steps between two versions, giving up at `limit`. */
    const steps = (a: number, b: number, limit: number) => {
      let n = 0
      for (; a !== b && n < limit; n++) {
        if (versions[a]!.depth >= versions[b]!.depth) a = versions[a]!.parent
        else b = versions[b]!.parent
      }
      return n
    }
    /** Turns version `a` into version `b`: undo to where they part, then redo. */
    const walk = (w: Working, a: number, b: number) => {
      const redo: Stored[] = []
      while (a !== b) {
        const [va, vb] = [versions[a]!, versions[b]!]
        if (va.depth >= vb.depth) {
          w.replace(va.from, va.added.length, va.removed)
          a = va.parent
        } else {
          redo.push(vb)
          b = vb.parent
        }
      }
      for (const s of redo.reverse()) w.replace(s.from, s.removed.length, s.added)
      return w
    }
    const open = (v: number): string => {
      const last = versions.length - 1
      if (v === last) return newest.text()
      let base = v
      while (versions[base]!.copy === undefined) base = versions[base]!.parent
      if (base === v) return versions[v]!.copy!
      const far = versions[v]!.depth - versions[base]!.depth
      return (steps(last, v, far) < far ? walk(newest.clone(), last, v) : walk(new Working(versions[base]!.copy!), base, v)).text()
    }
    return {
      start(text) {
        versions.push({ parent: -1, from: 0, removed: '', added: '', depth: 0, copy: text })
        newest = new Working(text)
      },
      edit(parent, { from, to, text }) {
        walk(newest, versions.length - 1, parent)
        const depth = versions[parent]!.depth + 1
        const removed = newest.slice(from, to)
        newest.replace(from, to - from, text)
        versions.push({ parent, from, removed, added: text, depth, ...(depth % every === 0 && { copy: newest.text() }) })
      },
      open,
      compare: (a, b) => wordDiff(open(a), open(b)),
      count(q) {
        // One pass in version order, counting again only around each edit, as Rootline does.
        const w = new Working(versions[0]!.copy!)
        const near = (from: number, length: number) => countIn(w.slice(Math.max(0, from - q.length + 1), Math.min(w.length, from + length + q.length - 1)), q)
        const counts = [countIn(versions[0]!.copy!, q)]
        for (let v = 1; v < versions.length; v++) {
          const s = versions[v]!
          walk(w, v - 1, s.parent)
          const was = near(s.from, s.removed.length)
          w.replace(s.from, s.removed.length, s.added)
          counts.push(counts[s.parent]! - was + near(s.from, s.added.length))
        }
        return counts
      },
    }
  }
}

export const METHODS = { ours, copies, changes: changes(), changes100: changes(100) } satisfies Record<string, () => Method>
export type MethodName = keyof typeof METHODS
