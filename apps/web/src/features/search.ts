/** Runs a search through time in the gaps between frames, and finds where each event happened. */
import { diff, findAll, type History, type TimeEvent, TimeSearch } from '@rootline/core'

/** Short enough that a key press or a drag step still fits in the same frame. */
const SLICE = 4
/** Lets a burst of typing finish before the search catches up. */
const SETTLE = 120

/** Reports as it goes; `done` is true once every version has been searched. */
export function runSearch(h: History, query: string, caseSensitive: boolean, on: (s: TimeSearch, done: boolean) => void): { refresh(): void; stop(): void } {
  const search = new TimeSearch(h, query, { caseSensitive })
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const work = () => {
    const done = search.advance(performance.now() + SLICE)
    if (!done) timer = setTimeout(work, 0)
    if (done) on(search, true)
  }
  const refresh = () => {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(work, SETTLE)
  }
  refresh()
  return { refresh, stop() { stopped = true; clearTimeout(timer) } }
}

/** Where to look in the event's version, and the match itself: at `at` in version `source`. */
export interface Place { from: number; to: number; source: number; at: number }

/**
 * Null if the match is no longer there: the newest version may have changed since the search.
 * An appearance is found in its own version, a disappearance in the one before. Only the
 * text near the changes is searched, since that is where the match came or went.
 */
export function placeOfEvent(h: History, { version, kind }: TimeEvent, query: string, caseSensitive: boolean): Place | null {
  const parent = h.parent(version)
  const appeared = kind === 'appeared'
  const source = appeared ? version : parent!
  const rope = h.version(source).rope
  const first = (from: number, to: number) => {
    const start = Math.max(0, from - query.length + 1)
    const i = findAll(rope.slice(start, Math.min(rope.length, to + query.length - 1)), query, { caseSensitive })[0]
    return i === undefined ? null : start + i
  }
  for (const c of parent === null ? [] : diff(h, parent, version)) {
    const at = appeared ? first(c.bFrom, c.bTo) : first(c.aFrom, c.aTo)
    if (at === null) continue
    if (appeared) return { from: at, to: at + query.length, source, at }
    const gone = Math.min(at, c.aFrom) + c.bFrom - c.aFrom
    return { from: gone, to: gone, source, at }
  }
  const at = first(0, rope.length)
  return at === null ? null : { from: at, to: at + query.length, source, at }
}

const AROUND = 40

/** The match with a few words on either side, on one line. */
export function snippet(h: History, { source, at }: Place, length: number): [before: string, match: string, after: string] {
  const rope = h.version(source).rope
  const flat = (from: number, to: number) => rope.slice(from, to).replace(/\s+/g, ' ')
  const start = Math.max(0, at - AROUND)
  const end = Math.min(rope.length, at + length + AROUND)
  const before = flat(start, at)
  const after = flat(at + length, end)
  return [
    start === 0 ? before : `…${before.replace(/^\S+ (?=.)/, '')}`,
    flat(at, at + length),
    end === rope.length ? after : `${after.replace(/(?<=.) \S*$/, '')}…`,
  ]
}
