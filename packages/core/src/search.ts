/**
 * Search through time: how many times a query occurs in every version.
 *
 * Instead of scanning each version in full (O(V·n)), each version's count is its parent's
 * count plus the change near its edits. A match that an edit could create or destroy lies
 * entirely within q-1 characters of the edit, so only that window is searched before and
 * after: O(k log n + window) per version.
 */
import { rawAncestorChanges } from './diff.ts'
import type { History } from './history.ts'

export interface TimeEvent {
  version: number
  kind: 'appeared' | 'disappeared'
  /** Matches in this version. */
  count: number
}

export interface TimeSearchResult {
  /** counts[id] = matches in version id (overlapping matches count separately). */
  counts: Int32Array
  /** Versions where the count went from zero to some, or from some to zero, in id order. */
  events: TimeEvent[]
}

function countIn(text: string, query: string): number {
  let n = 0
  for (let i = text.indexOf(query); i !== -1; i = text.indexOf(query, i + 1)) n++
  return n
}

export function timeSearch(h: History, query: string, { caseSensitive = true } = {}): TimeSearchResult {
  if (query === '') throw new RangeError('the query is empty')
  const q = caseSensitive ? query : query.toLowerCase()
  const norm = caseSensitive ? (s: string) => s : (s: string) => s.toLowerCase()
  const pad = q.length - 1
  const counts = new Int32Array(h.size)
  const events: TimeEvent[] = []
  counts[0] = countIn(norm(h.text(0)), q)
  if (counts[0] > 0) events.push({ version: 0, kind: 'appeared', count: counts[0] })

  for (let id = 1; id < h.size; id++) {
    const parent = h.parent(id)!
    const pr = h.version(parent).rope
    const cr = h.version(id).rope
    let delta = 0
    let win: { aFrom: number; aTo: number; bFrom: number; bTo: number } | null = null
    const flush = () => {
      if (!win) return
      delta += countIn(norm(cr.slice(win.bFrom, win.bTo)), q) - countIn(norm(pr.slice(win.aFrom, win.aTo)), q)
    }
    for (const c of rawAncestorChanges(pr, cr, parent)) {
      const aFrom = Math.max(0, c.aFrom - pad)
      const bFrom = Math.max(0, c.bFrom - pad)
      const aTo = Math.min(pr.length, c.aTo + pad)
      const bTo = Math.min(cr.length, c.bTo + pad)
      // Windows that overlap are searched once, so no match is counted twice.
      if (win && aFrom < win.aTo) {
        win.aTo = aTo
        win.bTo = bTo
      } else {
        flush()
        win = { aFrom, aTo, bFrom, bTo }
      }
    }
    flush()
    const count = counts[parent]! + delta
    counts[id] = count
    const before = counts[parent]!
    if (before === 0 && count > 0) events.push({ version: id, kind: 'appeared', count })
    else if (before > 0 && count === 0) events.push({ version: id, kind: 'disappeared', count })
  }
  return { counts, events }
}
