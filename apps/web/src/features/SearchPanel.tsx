/** A list of when a phrase appeared and disappeared, next to the text. */
import type { History, TimeEvent, TimeSearch } from '@rootline/core'
import { CaseSensitive, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react'
import { lineColour, when } from '../map/LineMap.tsx'
import { Button, cx, Tip } from '../ui/index.tsx'
import { type Place, placeOfEvent, runSearch, snippet } from './search.ts'

const BATCH = 100
const LONGEST = 200

export interface Found { query: string; caseSensitive: boolean; counts: readonly number[] }
export interface SearchBox { focus(query?: string): void }

export function SearchPanel({ history: h, revision, initial, onFound, onGo, onClose, box }: {
  history: History
  revision: number
  initial: string
  /** The finished result, or null when nothing is being searched for. */
  onFound(f: Found | null): void
  onGo(version: number, place: Place): void
  onClose(): void
  box: RefObject<SearchBox | null>
}) {
  const [query, setQuery] = useState(initial)
  const [caseSensitive, setCase] = useState(false)
  const [result, setResult] = useState<{ query: string; caseSensitive: boolean; search: TimeSearch; events: readonly TimeEvent[]; versions: number } | null>(null)
  const [limit, setLimit] = useState(BATCH)
  const [chosen, setChosen] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const run = useRef<ReturnType<typeof runSearch> | null>(null)
  const report = useRef(onFound)
  report.current = onFound

  useImperativeHandle(box, () => ({
    focus(q) {
      if (q) setQuery(q)
      input.current!.focus()
      input.current!.select()
    },
  }))
  useEffect(() => { input.current!.select() }, [])

  useEffect(() => {
    setResult(null)
    setLimit(BATCH)
    setChosen(null)
    report.current(null)
    if (query === '') return
    const r = runSearch(h, query, caseSensitive, (search) => {
      const counts = [...search.counts]
      setResult({ query, caseSensitive, search, events: [...search.events], versions: counts.filter((n) => n > 0).length })
      report.current({ query, caseSensitive, counts })
    })
    run.current = r
    return () => r.stop()
  }, [h, query, caseSensitive])
  useEffect(() => { run.current?.refresh() }, [revision])
  useEffect(() => () => report.current(null), [])

  /** Up and down move through the box and the list, like one column. */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return // the keys belong to the input method
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey) return
    const all = [input.current!, ...(list.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    const i = all.indexOf(document.activeElement as HTMLElement)
    if (i === -1) return
    e.preventDefault()
    all[Math.min(all.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]!.focus()
  }

  const events = result?.events ?? []
  return (
    <aside aria-label="Search through time" onKeyDown={onKeyDown} className="flex max-h-[45%] w-full shrink-0 flex-col border-line bg-bg max-lg:border-t lg:max-h-none lg:w-80 lg:border-l">
      <div className="flex items-center gap-1 p-2">
        <input
          ref={input} type="search" role="searchbox" aria-label="Search through time" placeholder="A word or phrase" value={query} maxLength={LONGEST} autoFocus
          onChange={(e) => setQuery(e.target.value)} className="h-9 w-full min-w-0 rounded-control border border-control bg-sheet px-3 [&::-webkit-search-cancel-button]:hidden"
          onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onClose() } }}
        />
        <Tip text="Match case"><Button kind="quiet" icon aria-label="Match case" aria-pressed={caseSensitive} className="shrink-0 aria-pressed:bg-ink aria-pressed:text-bg" onClick={() => setCase(!caseSensitive)}><CaseSensitive size={19} /></Button></Tip>
        <Tip text="Close (Esc)"><Button kind="quiet" icon className="shrink-0" aria-label="Close search" onClick={onClose}><X size={17} /></Button></Tip>
      </div>
      <p role="status" className="px-4 pb-2 text-soft">
        {query === '' ? 'Find when something was written, and when it went away.'
          : !result ? 'Searching'
            : events.length === 0 ? 'Never in this document.' : `In ${result.versions} of ${result.search.counts.length} versions`}
      </p>
      {result && events.length > 0 && (
        <ul ref={list} className="min-h-0 flex-1 overflow-y-auto border-t border-line">
          {events.slice(0, limit).map((e) => (
            <Entry key={e.version} h={h} event={e} query={result.query} caseSensitive={result.caseSensitive} chosen={e.version === chosen} onGo={(p) => { setChosen(e.version); onGo(e.version, p) }} />
          ))}
          {events.length > limit && <li className="p-2"><Button className="w-full" onClick={() => setLimit(limit + BATCH)}>Show more ({events.length - limit} left)</Button></li>}
        </ul>
      )}
    </aside>
  )
}

function Entry({ h, event: e, query, caseSensitive, chosen, onGo }: { h: History; event: TimeEvent; query: string; caseSensitive: boolean; chosen: boolean; onGo(p: Place): void }) {
  const v = h.version(e.version)
  const line = h.lineOf(e.version)
  // Only the newest version's text can still change.
  const place = useMemo(() => placeOfEvent(h, e, query, caseSensitive), [h, v.rope, e.kind, query, caseSensitive])
  const words = useMemo(() => place && snippet(h, place, query.length), [h, place, query.length])
  if (!place || !words) return null // gone a moment ago; the search is about to catch up
  const [before, match, after] = words
  const gone = e.kind === 'disappeared'
  return (
    <li className="border-b border-line">
      <button type="button" aria-current={chosen || undefined} onClick={() => onGo(place)} className={cx('w-full px-4 py-2.5 text-left -outline-offset-2', chosen ? 'bg-sheet' : 'hover:bg-sheet')}>
        <span className="flex items-baseline gap-2">
          <svg width="11" height="11" aria-hidden="true" className="shrink-0"><circle cx="5.5" cy="5.5" r="4" strokeWidth="2" stroke="var(--ink)" fill={gone ? 'none' : 'var(--ink)'} /></svg>
          <strong className="font-semibold">{gone ? 'Disappeared' : 'Appeared'}</strong>
          <span className="ml-auto text-sm whitespace-nowrap text-soft">Version {e.version}</span>
        </span>
        <span className="block text-sm text-soft">{when(v.updatedAt)}, <span style={{ color: lineColour(h, line) }}>{h.lineName(line)}</span></span>
        <span className="mt-0.5 block text-sm break-words">{before}{gone ? <del>{match}</del> : <mark className="find">{match}</mark>}{after}</span>
      </button>
    </li>
  )
}
