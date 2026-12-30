/** One file at two moments, as the rows of a comparison. */
import { lineDiff, type Project } from '@rootline/core'

export type Row =
  /** Line numbers count from 1. A side without a line has null. `change` counts the changes from 0. */
  | { kind: 'line'; a: number | null; b: number | null; left: string | null; right: string | null; change: number | null }
  | { kind: 'fold'; lines: number; a: number; b: number }

const AROUND = 3

export function fileRows(p: Project, file: number, a: number, b: number, around = AROUND): Row[] {
  const [was, now] = [p.version(a).tree.get(file), p.version(b).tree.get(file)]
  const read = (s: typeof was) => (s ? p.history(file).text(s.version).split('\n') : [])
  const [left, right] = [read(was), read(now)]
  const hunks = was && now ? lineDiff(p.history(file), was.version, now.version) : [{ aFrom: 0, aTo: left.length, bFrom: 0, bTo: right.length }]
  if (hunks.length === 0 || (left.length === 0 && right.length === 0)) return []
  const out: Row[] = []
  let [i, j] = [0, 0]
  const same = (to: number, first: boolean, last: boolean) => {
    const [head, tail] = [first ? 0 : around, last ? 0 : around]
    const count = to - i
    const line = () => out.push({ kind: 'line', a: i + 1, b: j + 1, left: left[i++]!, right: right[j++]!, change: null })
    if (count <= head + tail + 1) {
      while (i < to) line()
      return
    }
    for (let n = 0; n < head; n++) line()
    out.push({ kind: 'fold', lines: count - head - tail, a: i, b: j })
    i += count - head - tail
    j += count - head - tail
    while (i < to) line()
  }
  hunks.forEach((h, change) => {
    same(h.aFrom, change === 0, false)
    for (let n = 0; n < Math.max(h.aTo - h.aFrom, h.bTo - h.bFrom); n++) {
      const [x, y] = [h.aFrom + n < h.aTo, h.bFrom + n < h.bTo]
      out.push({ kind: 'line', a: x ? i + 1 : null, b: y ? j + 1 : null, left: x ? left[i++]! : null, right: y ? right[j++]! : null, change })
    }
  })
  same(left.length, false, true)
  return out
}

/** What differs between two lines, without their common start and end. The whole lines if they share little. */
export function middle(a: string, b: string): [[number, number], [number, number]] {
  const short = Math.min(a.length, b.length)
  let s = 0
  while (s < short && a[s] === b[s]) s++
  let e = 0
  while (e < short - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  return s + e < Math.max(a.length, b.length) / 4 ? [[0, a.length], [0, b.length]] : [[s, a.length - e], [s, b.length - e]]
}
