import type { Project } from '@rootline/core'
import { memo, useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { moment } from '../format.ts'
import { marksOf } from '../editor/marks.ts'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { Count } from '../timeline/Timeline.tsx'
import { FilePick } from './FilePick.tsx'
import { pointsOf } from './lines.ts'

const NARROWEST = 340
const MOST = 4
const LINES = 1200

/** The versions of one file up to the moment on screen, next to each other. */
export function Versions({ project, steps, file, shown, onFile, onLook }: { project: Project; steps: Steps; file: number | null; shown: number; onFile(file: number): void; onLook(entry: number): void }) {
  const box = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(2)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const seen = new ResizeObserver(() => setFit(Math.max(1, Math.min(MOST, Math.floor(el.clientWidth / NARROWEST)))))
    seen.observe(el)
    return () => seen.disconnect()
  }, [])
  // The columns may follow a drag a little later, so that the drag itself stays smooth.
  const at = useDeferredValue(shown)
  const points = useMemo(() => (file === null ? [] : pointsOf(steps, file, at)), [steps, file, at])
  const last = points.slice(-fit)
  return (
    <section className="dna" aria-label="Versions">
      <header><h2 className="sr-only">Versions</h2>{file !== null && <FilePick project={project} file={file} onFile={onFile} />}<p className="legend">The version at the moment shown, and the ones before it.</p></header>
      <div className="wall" ref={box}>
        {last.length === 0 && <p className="blank" role="status">This file did not exist yet at this moment.</p>}
        {last.map((p, i) => <Version key={p.moment} project={project} steps={steps} file={file!} entry={p.moment} before={points[points.length - last.length + i - 1]?.moment ?? null} onLook={onLook} here={i === last.length - 1} />)}
      </div>
    </section>
  )
}

const Version = memo(function Version({ project, steps, file, entry, before, here, onLook }: { project: Project; steps: Steps; file: number; entry: number; before: number | null; here: boolean; onLook(entry: number): void }) {
  const box = useRef<HTMLDivElement>(null)
  const text = useMemo(() => project.text(file, entry).split('\n'), [project, file, entry])
  const marks = useMemo(() => (before === null ? null : marksOf(project, file, before, entry)), [project, file, before, entry])
  const fresh = new Set(marks?.added.flatMap(([from, to]) => Array.from({ length: to - from }, (_, i) => from + i)))
  const cut = new Map(marks?.removed.filter((r) => !fresh.has(r.before)).map((r) => [r.before, r.text.length]))
  // Of a very long file, the part around the first change.
  const change = marks ? Math.min(marks.added[0]?.[0] ?? Infinity, marks.removed[0]?.before ?? Infinity) : 0
  const from = text.length <= LINES || change === Infinity ? 0 : Math.max(0, Math.min(text.length - LINES, change - 200))
  const until = from + LINES
  useLayoutEffect(() => {
    const el = box.current!
    const first = el.querySelector<HTMLElement>('.a, .cut')
    if (first) el.scrollTop = Math.max(0, first.offsetTop - 80)
  }, [entry, before])
  const when = moment(project.version(entry).updatedAt)
  return (
    <article className={here ? 'here' : ''}>
      <h3><button type="button" className="ev" onClick={() => onLook(entry)} {...(here && { 'aria-current': 'true' })}><b>{when}</b>{marks && <Count plus={marks.plus} minus={marks.minus} />}<small>{describe(project, steps.of(entry))}</small></button></h3>
      <div className="sheet" ref={box} tabIndex={0} role="region" aria-label={`The file as it was, ${when}`}>
        {from > 0 && <p className="p-3 text-soft">{from.toLocaleString('en')} lines before this are not shown.</p>}
        {text.slice(from, until).map((t, k) => { const i = from + k; return <div key={i} className={`${fresh.has(i) ? 'a' : ''} ${cut.has(i) ? 'cut' : ''}`} title={cut.has(i) ? `${cut.get(i)} removed here` : undefined}><i>{i + 1}</i>{fresh.has(i) && <span className="sr-only">Added: </span>}{t || ' '}</div> })}
        {cut.has(text.length) && until >= text.length && <div className="cut" title={`${cut.get(text.length)} removed here`}> </div>}
        {text.length > until && <p className="p-3 text-soft">{(text.length - until).toLocaleString('en')} lines after this are not shown.</p>}
      </div>
    </article>
  )
})
