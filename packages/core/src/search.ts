/**
 * Search through time: how many times a query occurs in every version.
 *
 * Instead of scanning each version in full (O(V·n)), each version's count is its parent's
 * count plus the change near its edits. A match that an edit could create or destroy lies
 * entirely within q-1 characters of the edit, so only that window is searched before and
 * after: O(k log n + window) per version.
 *
 * `TimeSearch` does this a few versions at a time, so it can run between two frames, and it
 * picks up versions added or still being typed since its last step.
 */
import { rawAncestorChanges } from './diff.ts'
import type { History } from './history.ts'
import type { Rope } from './rope.ts'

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

export interface SearchOptions {
  /** Default true. */
  caseSensitive?: boolean
}

/**
 * Lower case, one character at a time, so that every offset stays the same. A character whose
 * lower case is longer (the Turkish İ) keeps its form, and Σ does not depend on its neighbours.
 */
function fold(text: string): string {
  if (!/[\u0130\u03a3]/.test(text)) return text.toLowerCase()
  return Array.from(text, (c) => (c === '\u0130' ? c : c.toLowerCase())).join('')
}

/** Where `query` occurs in `text`. Overlapping matches count separately. */
export function findAll(text: string, query: string, { caseSensitive = true }: SearchOptions = {}): number[] {
  if (query === '') throw new RangeError('the query is empty')
  const [t, q] = caseSensitive ? [text, query] : [fold(text), fold(query)]
  const out: number[] = []
  for (let i = t.indexOf(q); i !== -1; i = t.indexOf(q, i + 1)) out.push(i)
  return out
}

export class TimeSearch {
  private readonly h: History
  private readonly query: string
  private readonly options: SearchOptions
  private readonly done: number[] = []
  private readonly found: TimeEvent[] = []
  /** The text searched for the newest version. Only that version can still change. */
  private newest: Rope | null = null

  constructor(h: History, query: string, options: SearchOptions = {}) {
    if (query === '') throw new RangeError('the query is empty')
    this.h = h
    this.query = query
    this.options = options
  }

  /** Matches in each version searched so far. */
  get counts(): readonly number[] {
    return this.done
  }

  get events(): readonly TimeEvent[] {
    return this.found
  }

  /**
   * Searches versions that are new or have changed until `performance.now()` passes `until`,
   * but always at least one. True once every version has been searched.
   */
  advance(until = Infinity): boolean {
    const { h, done, found } = this
    const last = done.length - 1
    if (last >= 0 && h.version(last).rope !== this.newest) {
      done.pop()
      if (found.at(-1)?.version === last) found.pop()
    }
    while (done.length < h.size) {
      const version = done.length
      const parent = h.parent(version)
      const before = parent === null ? 0 : done[parent]!
      const count = parent === null ? this.count(h.text(version)) : before + this.change(parent, version)
      done.push(count)
      this.newest = h.version(version).rope
      if (before === 0 && count > 0) found.push({ version, kind: 'appeared', count })
      else if (before > 0 && count === 0) found.push({ version, kind: 'disappeared', count })
      if (performance.now() > until) break
    }
    return done.length === h.size
  }

  private count(text: string): number {
    return findAll(text, this.query, this.options).length
  }

  /** How many more matches `version` has than its parent. */
  private change(parent: number, version: number): number {
    const pad = this.query.length - 1
    const pr = this.h.version(parent).rope
    const cr = this.h.version(version).rope
    let delta = 0
    let win: { aFrom: number; aTo: number; bFrom: number; bTo: number } | null = null
    const flush = () => {
      if (win) delta += this.count(cr.slice(win.bFrom, win.bTo)) - this.count(pr.slice(win.aFrom, win.aTo))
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
    return delta
  }
}

/** Searches every version at once. */
export function timeSearch(h: History, query: string, options: SearchOptions = {}): TimeSearchResult {
  const s = new TimeSearch(h, query, options)
  s.advance()
  return { counts: Int32Array.from(s.counts), events: [...s.events] }
}
