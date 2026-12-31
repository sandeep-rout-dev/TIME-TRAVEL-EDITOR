import type { Project } from '@rootline/core'
import { Diamond } from 'lucide-react'
import { useMemo } from 'react'
import { moment } from '../format.ts'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'

/** Breaks longer than this begin a new stretch of work. */
const REST = 30 * 60_000

/** The places in a history worth stopping at, oldest first: names, new files, merges, forks, and where work began again. */
export function momentsOf(project: Project, steps: Steps, tip: number): { entry: number; text: string; name: string | undefined }[] {
  const out = []
  let last: number | null = null
  for (const g of steps.chain(tip).reverse()) {
    const name = project.version(g.last).label
    const again = last !== null && g.from - last > REST
    const forked = project.children(g.last).filter((c) => project.parent(c) === g.last && project.lineOf(c) !== g.line)
    last = g.to
    if (g.kind === 'edit' && !name && !again && forked.length === 0) continue
    const text = g.kind === 'edit' && forked.length > 0 ? `${project.lineName(project.lineOf(forked[0]!))} begins here` : g.kind === 'edit' && again && !name ? 'Work goes on after a break' : describe(project, g)
    out.push({ entry: g.last, text, name })
  }
  return out
}

export function Moments({ project, steps, tip, shown, onLook }: { project: Project; steps: Steps; tip: number; shown: number; onLook(entry: number): void }) {
  const all = useMemo(() => momentsOf(project, steps, tip), [project, steps, tip])
  const at = all.findLastIndex((m) => m.entry <= shown)
  return (
    <>
      <h2 className="cap">Moments</h2>
      <ol className="scroll" tabIndex={0} aria-label="Moments">
        {all.map((m, i) => (
          <li key={m.entry}>
            <button type="button" className={`ev ${i === at ? 'on' : ''}`} {...(i === at && { 'aria-current': 'true' })} onClick={() => onLook(m.entry)}>
              <b>{m.name ? <span className="snap"><Diamond size={11} fill="currentColor" />{m.name}</span> : m.text}</b>
              <small>{moment(project.version(m.entry).updatedAt)}{m.name && `, ${m.text}`}</small>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}
