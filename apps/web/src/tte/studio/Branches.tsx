import type { Project, StepGroup } from '@rootline/core'
import { Diamond } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWide } from '../../ui/basic.tsx'
import { moment } from '../format.ts'
import { tipOf } from '../parts/HistoryPanel.tsx'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { Count } from '../timeline/Timeline.tsx'
import { graphOf, type GraphRow } from './graph.ts'

/** The height of a row, and on phones, where the time goes under the text. */
const ROWS = [40, 56] as const
const LANE = 22
const LEFT = 18
/** Many lanes are drawn closer together, so that they stay within this. */
const WIDEST = 300
/** Rows drawn above and below what is in sight. */
const MORE = 8

/** All branches, newest first. Only the rows in sight are drawn, however long the history is. */
export function Branches({ project, steps, shown, head, writable, onLook, onBranch, onCompare, onName }: {
  project: Project; steps: Steps; shown: number; head: number; writable: boolean
  onLook(entry: number): void; onBranch(entry: number): void; onCompare(entry: number): void; onName(entry: number): void
}) {
  const { rows, lanes } = useMemo(() => graphOf(project, steps), [project, steps])
  const tips = useMemo(() => new Map(project.lines().map((l) => [tipOf(project, l), project.lineName(l)])), [project, steps])
  const wide = useWide(768)
  const height = ROWS[wide ? 0 : 1]
  const lane = Math.min(LANE, (wide ? WIDEST : WIDEST / 3) / lanes)
  const box = useRef<HTMLDivElement>(null)
  const [seen, see] = useState({ from: 0, to: 30 })
  const look = () => {
    const el = box.current!
    const next = { from: Math.max(0, Math.floor(el.scrollTop / height) - MORE), to: Math.ceil((el.scrollTop + el.clientHeight) / height) + MORE }
    see((s) => (s.from === next.from && s.to === next.to ? s : next))
  }
  useLayoutEffect(() => {
    const resized = new ResizeObserver(look)
    resized.observe(box.current!)
    return () => resized.disconnect()
  }, [height])
  const at = steps.of(shown)
  const place = useMemo(() => rows.findIndex((r) => r.group === at), [rows, at])
  // The moment on screen stays in sight.
  useLayoutEffect(() => {
    const el = box.current!
    const top = place * height
    if (top < el.scrollTop + height || top > el.scrollTop + el.clientHeight - 2 * height) el.scrollTop = top - el.clientHeight / 2
    look()
  }, [place, height])
  const entry = at.last
  return (
    <section className="graph" aria-label="Branches">
      <header>
        <h2 className="sr-only">Branches</h2>
        <p><b>{moment(at.to)}</b> {describe(project, at)}</p>
        <button type="button" className="b small" disabled={entry === head} onClick={() => onCompare(entry)}>Compare with now</button>
        <button type="button" className="b small" disabled={!writable || entry === head} onClick={() => { onBranch(entry); box.current!.focus() }}>{tips.has(entry) ? 'Work on this branch' : 'Branch from here'}</button>
        <button type="button" className="b small" disabled={!writable} onClick={() => onName(entry)}>Name</button>
      </header>
      <div className="rows" ref={box} onScroll={look} tabIndex={0} role="region" aria-label="All moments, newest first">
        <ol style={{ height: rows.length * height, paddingTop: seen.from * height }}>
          {rows.slice(seen.from, seen.to).map((r, i) => (
            <li key={r.group.first} aria-setsize={rows.length} aria-posinset={seen.from + i + 1}>
              <Row row={r} project={project} steps={steps} height={height} lane={lane} width={LEFT * 2 + (lanes - 1) * lane} on={r.group === at} here={steps.of(head) === r.group} branch={tips.get(r.group.last)} label={project.version(r.group.last).label} onLook={onLook} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/** Drawn once for each state of the history, so that a drag redraws two rows and not all of them. */
const Row = memo(function Row({ row, project, steps, height, lane, width, on, here, branch, label, onLook }: {
  row: GraphRow; project: Project; steps: Steps; height: number; lane: number; width: number; on: boolean; here: boolean; branch: string | undefined; label: string | undefined; onLook(entry: number): void
}) {
  const g = row.group
  const x = (l: number) => LEFT + l * lane
  const colour = (l: number) => (l === 0 ? 'var(--track)' : `var(--lane-${(l - 1) % 3})`)
  const mid = height / 2
  const own = x(row.lane)
  return (
    <button type="button" className={`moment ${on ? 'on' : ''}`} style={{ height }} {...(on && { 'aria-current': 'true' })} onClick={() => onLook(g.last)}>
      <svg width={width} height={height} aria-hidden="true" fill="none" strokeWidth={2.5}>
        {row.through.map((l) => <path key={l} d={`M${x(l)} 0V${height}`} stroke={colour(l)} />)}
        {row.forks.map((l) => <path key={l} d={`M${x(l)} 0C${x(l)} ${mid} ${x(l)} ${mid} ${own} ${mid}`} stroke={colour(l)} />)}
        {row.merged !== null && <path d={`M${own} ${mid}C${x(row.merged)} ${mid} ${x(row.merged)} ${mid} ${x(row.merged)} ${height}`} stroke={colour(row.merged)} />}
        {row.up && <path d={`M${own} 0V${mid}`} stroke={colour(row.lane)} />}
        {row.down && <path d={`M${own} ${mid}V${height}`} stroke={colour(row.lane)} />}
        {label ? <path d={`M${own} ${mid - 8}l8 8-8 8-8-8z`} fill="var(--snap)" stroke="var(--bg2)" /> : <circle cx={own} cy={mid} r={on ? 7 : 5} fill={on ? 'var(--time)' : 'var(--bg2)'} stroke={on ? 'var(--bg2)' : colour(row.lane)} />}
      </svg>
      <span className="said"><b>{describe(project, g)}</b>{label && <span className="snap"><Diamond size={10} fill="currentColor" />{label}</span>}{branch && <span className="chip">{branch}</span>}{here && <span className="chip live">you are here</span>}</span>
      <Lines steps={steps} g={g} />
      <small>{moment(g.to)}</small>
    </button>
  )
})

/** Counting the lines of a large file takes a few milliseconds, so each row does it after it is drawn. */
function Lines({ steps, g }: { steps: Steps; g: StepGroup }) {
  const [, count] = useState(0)
  const known = steps.known(g)
  useEffect(() => {
    if (known) return
    const t = setTimeout(() => {
      steps.lines(g)
      count((n) => n + 1)
    })
    return () => clearTimeout(t)
  }, [steps, g, known])
  return known ? <Count {...known} /> : <span />
}
