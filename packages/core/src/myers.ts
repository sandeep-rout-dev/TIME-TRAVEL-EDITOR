/**
 * Myers' O(ND) difference algorithm (Myers 1986), written from scratch.
 *
 * Finds the shortest edit script (fewest insertions + deletions) between two sequences.
 * N = combined length, D = size of the answer: fast when the inputs are similar.
 */

/** a[aFrom, aTo) is replaced by b[bFrom, bTo). Indices are positions in the sequences. */
export interface Hunk {
  aFrom: number
  aTo: number
  bFrom: number
  bTo: number
}

/**
 * Returns hunks in order, each separated from the next by at least one matching element,
 * or null if more than `maxD` edits would be needed (callers then treat it as one change).
 */
export function myers<T>(a: readonly T[], b: readonly T[], maxD = Infinity): Hunk[] | null {
  // Common prefix and suffix cost nothing; strip them first.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const n = endA - start
  const m = endB - start
  if (n === 0 && m === 0) return []
  if (n === 0 || m === 0) return n + m > maxD ? null : [{ aFrom: start, aTo: endA, bFrom: start, bTo: endB }]

  // v[k] = furthest x reached on diagonal k (k = x - y). trace[d] keeps v[-d..d] after round d.
  const max = n + m
  const offset = max + 1
  const v = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []
  const eq = (x: number, y: number) => a[start + x] === b[start + y]
  let found = -1
  for (let d = 0; d <= max && d <= maxD; d++) {
    for (let k = -d; k <= d; k += 2) {
      // Step down (an insertion) from diagonal k+1, or right (a deletion) from k-1.
      let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1
      let y = x - k
      while (x < n && y < m && eq(x, y)) {
        x++
        y++
      }
      v[offset + k] = x
      if (x >= n && y >= m) found = d
    }
    trace.push(v.slice(offset - d, offset + d + 1))
    if (found >= 0) break
  }
  if (found < 0) return null

  // Walk back from (n, m), recording each edit; snake moves are free.
  const edits: [del: boolean, x: number, y: number][] = []
  let x = n
  let y = m
  for (let d = found; d > 0; d--) {
    const prev = trace[d - 1]!
    const at = (k: number) => prev[k + d - 1]!
    const k = x - y
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const prevK = down ? k + 1 : k - 1
    const prevX = at(prevK)
    const prevY = prevX - prevK
    edits.push(down ? [false, prevX, prevY] : [true, prevX, prevY])
    x = prevX
    y = prevY
  }
  edits.reverse()

  // Group edits that touch into hunks.
  const hunks: Hunk[] = []
  for (const [del, ex, ey] of edits) {
    const last = hunks.at(-1)
    const hx = start + ex
    const hy = start + ey
    if (last && last.aTo === hx && last.bTo === hy) {
      if (del) last.aTo++
      else last.bTo++
    } else {
      hunks.push({ aFrom: hx, aTo: hx + (del ? 1 : 0), bFrom: hy, bTo: hy + (del ? 0 : 1) })
    }
  }
  return hunks
}
