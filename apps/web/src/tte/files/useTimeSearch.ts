/** Finds when a text came and went, in every file the project ever had. */
import { type Project, TimeSearch } from '@rootline/core'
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
        const h = p.history(file)
        search ??= new TimeSearch(h, query, { caseSensitive })
        if (!search.advance(until)) break
        if (search.events.length > 0) {
          const entries = p.entriesByVersion(file)
          for (const e of search.events) {
            const entry = entries.get(e.version)
            if (entry === undefined) continue
            const place = placeOfEvent(h, e, query, caseSensitive)
            hits.push({ file, kind: e.kind, entry, place, words: place && short(snippet(h, place, query.length)) })
          }
        }
        search = null
        file++
      }
      if (stopped) return
      if (file < p.fileCount) timer = setTimeout(work, 0)
      else setResult({ hits: hits.sort((a, b) => b.entry - a.entry), done: true, query })
    }
    timer = setTimeout(work, SETTLE)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [p, query, caseSensitive, on, revision])
  return result
}
