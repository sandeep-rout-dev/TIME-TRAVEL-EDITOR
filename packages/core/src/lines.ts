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
 */
export function lineDiff(h: History, a: number, b: number, options?: DiffOptions): Hunk[] {
  const changes = diff(h, a, b, options)
  if (changes.length === 0) return []
  const [ta, tb] = [h.text(a), h.text(b)]
  const [sa, sb] = [lineStarts(ta), lineStarts(tb)]
  const near: Hunk[] = []
  for (const c of changes) {
    const next = { aFrom: lineOfOffset(sa, c.aFrom), aTo: lineOfOffset(sa, c.aTo) + 1, bFrom: lineOfOffset(sb, c.bFrom), bTo: lineOfOffset(sb, c.bTo) + 1 }
    const last = near.at(-1)
    if (last && (next.aFrom < last.aTo || next.bFrom < last.bTo)) Object.assign(last, { aTo: next.aTo, bTo: next.bTo })
    else near.push(next)
  }
  const linesOf = (text: string, starts: readonly number[], from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => text.slice(starts[from + i], from + i + 1 < starts.length ? starts[from + i + 1]! - 1 : text.length))
  return near.flatMap((n) => (myers(linesOf(ta, sa, n.aFrom, n.aTo), linesOf(tb, sb, n.bFrom, n.bTo), 2000) ?? [{ aFrom: 0, aTo: n.aTo - n.aFrom, bFrom: 0, bTo: n.bTo - n.bFrom }])
    .map((k) => ({ aFrom: k.aFrom + n.aFrom, aTo: k.aTo + n.aFrom, bFrom: k.bFrom + n.bFrom, bTo: k.bTo + n.bFrom })))
}
