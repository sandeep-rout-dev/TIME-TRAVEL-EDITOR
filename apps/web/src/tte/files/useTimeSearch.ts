/** Finds when a text came and went, in every file the project ever had. */
import { findAll, type Project, TimeSearch } from '@rootline/core'
import { useEffect, useState } from 'react'
import { type Place, placeOfEvent, snippet } from '../../features/search.ts'

export interface TimeHit {
  file: number
  kind: 'appeared' | 'disappeared'
  /** The entry where it happened. */
  entry: number
  place: Place | null
  words: [before: string, match: string, after: string] | null
}

/** The panel is narrow, so little fits before the match. */
const short = ([before, match, after]: [string, string, string]): [string, string, string] => [before.length > 14 ? `…${before.slice(-13)}` : before, match, after]

const SLICE = 6
const SETTLE = 200

/**
 * When a text came and went in one file, told by the steps of the project. The versions of the
 * file alone would not know that a restore brought an older one back, or that the file was
 * deleted. `counts`: how often each version has the text.
 */
function hitsIn(p: Project, file: number, counts: readonly number[], query: string, caseSensitive: boolean): TimeHit[] {
  const h = p.history(file)
  const has = (version: number | undefined) => version !== undefined && counts[version]! > 0
  const first = (version: number) => findAll(h.text(version), query, { caseSensitive })[0]!
  const out: TimeHit[] = []
  for (let entry = 0; entry < p.size; entry++) {
    const e = p.version(entry)
    if (!e.changes.some((c) => c.file === file)) continue
    const parent = e.parents[0]
    const before = parent === undefined ? undefined : p.version(parent).tree.get(file)?.version
    const after = e.tree.get(file)?.version
    if (has(before) === has(after)) continue
    const kind = has(after) ? 'appeared' : 'disappeared'
    // Where it was typed or deleted, if that is what happened; or else the first place it is at.
    let place = after !== undefined && h.parent(after) === (before ?? null) ? placeOfEvent(h, { version: after, kind, count: 0 }, query, caseSensitive) : null
    const source = kind === 'appeared' ? after! : before!
    if (!place) {
      const at = first(source)
      const from = kind === 'appeared' ? at : Math.min(at, after === undefined ? 0 : h.version(after).rope.length)
      place = { from, to: kind === 'appeared' ? at + query.length : from, source, at }
    }
    out.push({ file, kind, entry, place, words: short(snippet(h, place, query.length)) })
  }
  return out
}

const inOrder = (hits: TimeHit[]) => hits.sort((a, b) => b.entry - a.entry || a.file - b.file)

/** All of it at once. Newest first. */
export function timeHits(p: Project, query: string, caseSensitive: boolean): TimeHit[] {
  return inOrder(Array.from({ length: p.fileCount }, (_, file) => file).flatMap((file) => {
    const search = new TimeSearch(p.history(file), query, { caseSensitive })
    search.advance()
    return search.counts.some((n) => n > 0) ? hitsIn(p, file, search.counts, query, caseSensitive) : []
  }))
}

/** Newest first. `done` is false while it still looks. */
export function useTimeSearch(p: Project, query: string, caseSensitive: boolean, on: boolean, revision: number): { hits: TimeHit[]; done: boolean } {
  const [result, setResult] = useState<{ hits: TimeHit[]; done: boolean; query: string }>({ hits: [], done: true, query: '' })
  useEffect(() => {
    if (!on || !query) return setResult({ hits: [], done: true, query })
    setResult((r) => ({ hits: r.query === query ? r.hits : [], done: false, query }))
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const hits: TimeHit[] = []
    let file = 0
    let search: TimeSearch | null = null
    const work = () => {
      const until = performance.now() + SLICE
      while (!stopped && file < p.fileCount && performance.now() < until) {
        search ??= new TimeSearch(p.history(file), query, { caseSensitive })
        if (!search.advance(until)) break
        if (search.counts.some((n) => n > 0)) hits.push(...hitsIn(p, file, search.counts, query, caseSensitive))
        search = null
        file++
      }
      if (stopped) return
      if (file < p.fileCount) timer = setTimeout(work, 0)
      else setResult({ hits: inOrder(hits), done: true, query })
    }
    timer = setTimeout(work, SETTLE)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [p, query, caseSensitive, on, revision])
  return result
}
