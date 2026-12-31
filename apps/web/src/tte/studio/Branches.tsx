import type { Project } from '@rootline/core'
import { Diamond } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import { moment } from '../format.ts'
import { tipOf } from '../parts/HistoryPanel.tsx'
import { useWide } from '../../ui/basic.tsx'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { Count } from '../timeline/Timeline.tsx'
import { graphOf, type GraphRow } from './graph.ts'

/** The height of a row, and on phones, where the time goes under the text. */
const ROWS = [40, 56] as const
const LANE = 22
const LEFT = 18
const BATCH = 150
/** More lanes than this are drawn closer together. */
const WIDEST = 300

export function Branches({ project, steps, shown, head, writable, onLook, onBranch, onCompare, onName }: {
  project: Project; steps: Steps; shown: number; head: number; writable: boolean
  onLook(entry: number): void; onBranch(entry: number): void; onCompare(entry: number): void; onName(entry: number): void
}) {
  const { rows, lanes } = useMemo(() => graphOf(project, steps), [project, steps])
  const [most, setMost] = useState(BATCH)
  const at = steps.of(shown)
  const tips = useMemo(() => new Map(project.lines().map((l) => [tipOf(project, l), project.lineName(l)])), [project, steps])
  const wide = useWide(768)
  const height = ROWS[wide ? 0 : 1]
  const lane = Math.min(LANE, (wide ? WIDEST : WIDEST / 3) / lanes)
  // The moment on screen is always in the list, however old it is.
  const until = Math.max(most, rows.findIndex((r) => r.group === at) + 20)
  return (
    <section className="graph" aria-label="Branches" tabIndex={0}>
      <h2 className="sr-only">Branches</h2>
      <ol>
        {rows.slice(0, until).map((r) => (
          <li key={r.group.first} className={r.group === at ? 'on' : ''}>
            <Row row={r} project={project} steps={steps} height={height} lane={lane} width={LEFT * 2 + (lanes - 1) * lane} on={r.group === at} here={steps.of(head) === r.group} branch={tips.get(r.group.last)} label={project.version(r.group.last).label} onLook={onLook} />
            {r.group === at && (
              <span className="acts-here">
                <button type="button" className="b small" disabled={r.group.last === head} onClick={() => onCompare(r.group.last)}>Compare with now</button>
                <button type="button" className="b small" disabled={!writable || r.group.last === head} onClick={() => onBranch(r.group.last)}>{tips.has(r.group.last) ? 'Work on this branch' : 'Branch from here'}</button>
                <button type="button" className="b small" disabled={!writable} onClick={() => onName(r.group.last)}>Name</button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {rows.length > until && <button type="button" className="b small m-4" onClick={() => setMost(until + 400)}>Show earlier moments</button>}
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
    <button type="button" className="moment" style={{ height }} {...(on && { 'aria-current': 'true' })} onClick={() => onLook(g.last)}>
      <svg width={width} height={height} aria-hidden="true" fill="none" strokeWidth={2.5}>
        {row.through.map((l) => <path key={l} d={`M${x(l)} 0V${height}`} stroke={colour(l)} />)}
        {row.forks.map((l) => <path key={l} d={`M${x(l)} 0C${x(l)} ${mid} ${x(l)} ${mid} ${own} ${mid}`} stroke={colour(l)} />)}
        {row.merged !== null && <path d={`M${own} ${mid}C${x(row.merged)} ${mid} ${x(row.merged)} ${mid} ${x(row.merged)} ${height}`} stroke={colour(row.merged)} />}
        {row.up && <path d={`M${own} 0V${mid}`} stroke={colour(row.lane)} />}
        {row.down && <path d={`M${own} ${mid}V${height}`} stroke={colour(row.lane)} />}
        {label ? <path d={`M${own} ${mid - 8}l8 8-8 8-8-8z`} fill="var(--snap)" stroke="var(--bg2)" /> : <circle cx={own} cy={mid} r={on ? 7 : 5} fill={on ? 'var(--time)' : 'var(--bg2)'} stroke={on ? 'var(--bg2)' : colour(row.lane)} />}
      </svg>
      <span className="said"><b>{describe(project, g)}</b>{label && <span className="snap"><Diamond size={10} fill="currentColor" />{label}</span>}{branch && <span className="chip">{branch}</span>}{here && <span className="chip live">you are here</span>}</span>
      <Count {...steps.lines(g)} />
      <small>{moment(g.to)}</small>
    </button>
  )
})
