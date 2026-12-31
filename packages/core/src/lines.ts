/** The difference between two versions in whole lines, as code is read. */
import { type DiffOptions, diff } from './diff.ts'
import type { History } from './history.ts'
import { type Hunk, myers } from './myers.ts'

/** The start of every line. */
export function lineStarts(text: string): number[] {
  const out = [0]
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) out.push(i + 1)
  return out
}

/** A text with the places of its lines, so that whoever compares many versions reads each only once. */
export class LineText {
  readonly text: string
  readonly starts: readonly number[]
  constructor(text: string) {
    this.text = text
    this.starts = lineStarts(text)
  }

  slice(from: number, to: number): string[] {
    const { text, starts } = this
    return Array.from({ length: to - from }, (_, i) => text.slice(starts[from + i], from + i + 1 < starts.length ? starts[from + i + 1]! - 1 : text.length))
  }
}

/** The line that an offset is in, counted from 0. */
export function lineOfOffset(starts: readonly number[], at: number): number {
  let [lo, hi] = [0, starts.length - 1]
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid]! <= at) lo = mid
    else hi = mid - 1
  }
  return lo
}

/**
 * Lines aFrom..aTo of version `a` became lines bFrom..bTo of version `b`, counted from 0 and
 * without the last. The structural diff finds the places, so only the lines there are compared.
 * `texts`: the two versions, if they have been read already.
 */
export function lineDiff(h: History, a: number, b: number, options?: DiffOptions, texts?: { a: LineText; b: LineText }): Hunk[] {
  const changes = diff(h, a, b, options)
  if (changes.length === 0) return []
  const { a: ta, b: tb } = texts ?? { a: new LineText(h.text(a)), b: new LineText(h.text(b)) }
  const [sa, sb] = [ta.starts, tb.starts]
  const near: Hunk[] = []
  for (const c of changes) {
    const next = { aFrom: lineOfOffset(sa, c.aFrom), aTo: lineOfOffset(sa, c.aTo) + 1, bFrom: lineOfOffset(sb, c.bFrom), bTo: lineOfOffset(sb, c.bTo) + 1 }
    const last = near.at(-1)
    if (last && (next.aFrom < last.aTo || next.bFrom < last.bTo)) Object.assign(last, { aTo: next.aTo, bTo: next.bTo })
    else near.push(next)
  }
  const one = (t: LineText) => (line: number) => t.slice(line, line + 1)[0]
  return near.flatMap((n) => (myers(ta.slice(n.aFrom, n.aTo), tb.slice(n.bFrom, n.bTo), 2000) ?? [{ aFrom: 0, aTo: n.aTo - n.aFrom, bFrom: 0, bTo: n.bTo - n.bFrom }])
    .map((k) => ({ aFrom: k.aFrom + n.aFrom, aTo: k.aTo + n.aFrom, bFrom: k.bFrom + n.bFrom, bTo: k.bTo + n.bFrom })))
    .flatMap((k, i, all) => split(k, all[i + 1], one(ta), one(tb), sa.length))
}

/**
 * A changed line followed by a new block often ends like the text after it: a bracket and an
 * empty line. Then "this line changed, and a block was added further down" is as true as "this
 * line became all of that", and much closer to what was done.
 */
function split(k: Hunk, next: Hunk | undefined, a: (line: number) => string | undefined, b: (line: number) => string | undefined, end: number): Hunk[] {
  const [gone, come] = [k.aTo - k.aFrom, k.bTo - k.bFrom]
  const paired = Math.min(gone, come)
  if (paired === 0 || gone === come) return [k]
  const longer = come > gone ? (i: number) => b(k.bFrom + i) : (i: number) => a(k.aFrom + i)
  const most = Math.min(Math.abs(come - gone), (next?.aFrom ?? end) - k.aTo)
  let same = 0
  while (same < most && longer(paired + same) === a(k.aTo + same)) same++
  if (same === 0) return [k]
  return [
    { aFrom: k.aFrom, aTo: k.aFrom + paired, bFrom: k.bFrom, bTo: k.bFrom + paired },
    { aFrom: k.aFrom + paired + same, aTo: k.aTo + same, bFrom: k.bFrom + paired + same, bTo: k.bTo + same },
  ]
}

/**
 * `lineDiff` as places in the two texts, for merging code. Every line counts with the line
 * break after it; at the end of a text without one, the break before it is taken instead.
 */
export function lineChanges(h: History, a: number, b: number): Hunk[] {
  const [ta, tb] = [h.text(a), h.text(b)]
  const [sa, sb] = [lineStarts(ta), lineStarts(tb)]
  const at = (starts: readonly number[], text: string, line: number) => starts[line] ?? text.length + 1
  return lineDiff(h, a, b).map((n) => {
    const [aFrom, bFrom] = [at(sa, ta, n.aFrom), at(sb, tb, n.bFrom)]
    const past = aFrom > ta.length || bFrom > tb.length ? 1 : 0
    return { aFrom: aFrom - past, aTo: Math.min(ta.length, at(sa, ta, n.aTo) - past), bFrom: bFrom - past, bTo: Math.min(tb.length, at(sb, tb, n.bTo) - past) }
  })
}
