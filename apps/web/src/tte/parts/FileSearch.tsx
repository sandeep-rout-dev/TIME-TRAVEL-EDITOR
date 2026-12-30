import type { Project } from '@rootline/core'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { plural } from '../../engine/app.ts'
import { searchFiles } from '../files/search.ts'

export function FileSearch({ project, revision, initial, onGo }: { project: Project; revision: number; /** Changes each time the search is asked for. */ initial: { text: string }; onGo(file: number, from: number, to: number): void }) {
  const [query, setQuery] = useState(initial.text)
  const [exact, setExact] = useState(false)
  const asked = useDeferredValue(query)
  const now = useDeferredValue(revision)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (initial.text) setQuery(initial.text)
    input.current?.focus()
    input.current?.select()
  }, [initial])
  const { files, total, more } = useMemo(() => searchFiles(project, asked, exact), [project, now, asked, exact])
  return (
    <>
      <div className="cap"><h2>Search in files</h2></div>
      <div className="grid gap-2 px-3 pb-3">
        <input ref={input} className="field" type="search" aria-label="Text to find in all files" placeholder="Find in all files" value={query} spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
        <label className="flex items-center gap-2 text-[12px] text-soft"><input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} className="accent-(--btn)" />Match case</label>
        <p role="status" className="text-[12px] text-soft">
          {!asked ? 'Searches the files as they are now.' : total === 0 ? 'Nothing found.' : more ? `The first ${total.toLocaleString('en')} matches.` : `${plural(total, 'match', 'matches')} in ${plural(files.length, 'file')}`}
        </p>
      </div>
      <div className="scroll">
        {files.map((f) => (
          <section key={f.file} className="pb-3">
            <h3 className="truncate px-2 py-1 text-[12px]" title={f.path}>{f.path}</h3>
            {f.lines.map((l) => (
              <button key={l.line} type="button" className="hit" onClick={() => onGo(f.file, l.from, l.from + asked.length)}>
                <span className="n"><span className="sr-only">Line </span>{l.line}</span>
                <span>{pieces(l.text, l.at, asked.length).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </>
  )
}

/** The text cut at its matches: every second piece is one. Matches that overlap are joined to the first. */
function pieces(text: string, at: readonly number[], length: number): string[] {
  const out: string[] = []
  let end = 0
  for (const from of at) {
    if (from < end) continue
    out.push(text.slice(end, from), text.slice(from, from + length))
    end = from + length
  }
  return [...out, text.slice(end)]
}
