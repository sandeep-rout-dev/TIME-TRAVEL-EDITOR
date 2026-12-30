import type { Project } from '@rootline/core'
import { ArrowDown, ArrowLeftRight, ArrowUp, X } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { plural } from '../../engine/app.ts'
import { marksOf } from '../editor/marks.ts'
import { moment } from '../format.ts'
import { Count } from '../timeline/Timeline.tsx'
import { fileRows, middle, type Row } from './rows.ts'

export interface Ends { a: number; b: number; active: 'a' | 'b' }
const MOST = 600

/** Two moments of the project side by side, one file at a time. The timeline moves the chosen end. */
export function Compare({ project, revision, head, ends, onEnds, writable, onRestore, onClose }: {
  project: Project; revision: number; head: number; ends: Ends; onEnds(e: Ends): void; writable: boolean
  onRestore(entry: number, file: number): void; onClose(): void
}) {
  const box = useRef<HTMLElement>(null)
  const [wide, setWide] = useState(true)
  useLayoutEffect(() => {
    const seen = new ResizeObserver(([e]) => setWide(e!.contentRect.width >= 860))
    seen.observe(box.current!)
    return () => seen.disconnect()
  }, [])
  const [split, setSplit] = useState(true)
  const [chosen, choose] = useState<number | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const { a, b } = ends
  const files = useMemo(() => project.compare(a, b).map((c) => ({ ...c, ...(({ plus, minus }) => ({ plus, minus }))(marksOf(project, c.file, a, b)) })), [project, revision, a, b])
  const open = files.find((f) => f.file === chosen) ?? files[0]
  const rows = useMemo(() => (open ? fileRows(project, open.file, a, b) : []), [project, revision, open?.file, a, b])
  const [most, setMost] = useState(MOST)
  useEffect(() => { setMost(MOST) }, [open?.file, a, b])
  const side = split && wide

  const go = (by: 1 | -1) => {
    const box = body.current!
    const all = [...box.querySelectorAll<HTMLElement>('[data-change]')]
    const at = box.getBoundingClientRect().top + 60
    const next = by > 0 ? all.find((e) => e.getBoundingClientRect().top > at + 4) : all.findLast((e) => e.getBoundingClientRect().top < at - 4)
    if (next) box.scrollTop += next.getBoundingClientRect().top - at
  }
  const end = (k: 'a' | 'b') => (
    <button type="button" className="end" aria-pressed={ends.active === k} onClick={() => onEnds({ ...ends, active: k })}>
      <b>{k.toUpperCase()}</b>{ends[k] === head ? 'Live' : moment(project.version(ends[k]).updatedAt)}<small>{project.version(ends[k]).label ?? project.lineName(project.lineOf(ends[k]))}</small>
    </button>
  )
  return (
    <section className="cmp" aria-label="Compare" ref={box}>
      <header>
        <h2 className="sr-only">Compare two moments</h2>
        {end('a')}
        <button type="button" className="ic" aria-label="Swap A and B" title="Swap A and B" onClick={() => onEnds({ ...ends, a: b, b: a })}><ArrowLeftRight size={15} /></button>
        {end('b')}
        <p className="hint">The timeline moves {ends.active.toUpperCase()}.</p>
        <span className="ml-auto flex items-center gap-1">
          {wide && <button type="button" className="b small" aria-pressed={!split} onClick={() => setSplit(!split)}>{split ? 'One column' : 'Side by side'}</button>}
          <button type="button" className="ic" aria-label="Previous change" title="Previous change" onClick={() => go(-1)}><ArrowUp size={16} /></button>
          <button type="button" className="ic" aria-label="Next difference" title="Next difference" onClick={() => go(1)}><ArrowDown size={16} /></button>
          <button type="button" className="ic" aria-label="Close compare" title="Close" onClick={onClose}><X size={17} /></button>
        </span>
      </header>
      {files.length === 0 ? <p className="blank" role="status">{a === b ? 'Both ends are the same moment. Move one of them on the timeline.' : 'There is no difference between these moments.'}</p> : (
        <div className="cmpbody">
          <nav aria-label="Changed files">
            <p role="status" className="cap">{plural(files.length, 'changed file')}</p>
            {files.map((f) => (
              <button key={f.file} type="button" className="row" aria-current={f === open} onClick={() => choose(f.file)} title={(f.after ?? f.before)!.path}>
                <span className="name"><span>{(f.after ?? f.before)!.path}</span></span>
                <span className="pr-2 text-[11px] whitespace-nowrap">{!f.before ? <i className="tag new">new</i> : !f.after ? <i className="tag gone">deleted</i> : f.before.path !== f.after.path ? <i className="tag">renamed</i> : null} <Count plus={f.plus} minus={f.minus} /></span>
              </button>
            ))}
          </nav>
          {open && (
            <div className="diff" ref={body} tabIndex={0} role="region" aria-label={`Differences in ${(open.after ?? open.before)!.path}`}>
              <div className="what">
                <span className="truncate">{open.before && open.after && open.before.path !== open.after.path && <>{open.before.path} → </>}{(open.after ?? open.before)!.path}</span>
                {writable && b === head && open.before && <button type="button" className="b small" onClick={() => onRestore(a, open.file)}>Bring back A’s version</button>}
              </div>
              {rows.length === 0 && <p className="p-4 text-soft">Only the name changed.</p>}
              <Table rows={rows.slice(0, most)} side={side} />
              {rows.length > most && <button type="button" className="b small m-3" onClick={() => setMost(most + 2000)}>Show the rest</button>}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function Table({ rows, side }: { rows: readonly Row[]; side: boolean }) {
  let last: number | null = null
  const first = (r: Row) => {
    const change = r.kind === 'line' ? r.change : null
    const starts = change !== null && change !== last
    last = change
    return starts ? { 'data-change': change } : {}
  }
  const text = (r: Extract<Row, { kind: 'line' }>, k: 'left' | 'right') => {
    const t = r[k]
    if (t === null) return ''
    if (r.change === null || r.left === null || r.right === null) return t || ' '
    const [from, to] = middle(r.left, r.right)[k === 'left' ? 0 : 1]
    return <>{t.slice(0, from)}<mark>{t.slice(from, to)}</mark>{t.slice(to) || (to === from ? ' ' : '')}</>
  }
  const n = (v: number | null) => <td className="n">{v}</td>
  return (
    <table className={side ? 'side-by-side' : ''}>
      <caption className="sr-only">{side ? 'A on the left, B on the right' : 'Removed and added lines'}</caption>
      <colgroup>{(side ? ['num', '', 'num', ''] : ['num', 'num', '']).map((c, i) => <col key={i} className={c} />)}</colgroup>
      <tbody>
        {rows.map((r, i) => {
          if (r.kind === 'fold') return <tr key={i} className="fold"><td colSpan={side ? 4 : 3}>{plural(r.lines, 'unchanged line')}</td></tr>
          const mark = first(r)
          if (side) {
            return (
              <tr key={i} {...mark}>
                {n(r.a)}<td className={r.change === null ? '' : r.left === null ? 'none' : 'd'}>{text(r, 'left')}</td>
                {n(r.b)}<td className={r.change === null ? '' : r.right === null ? 'none' : 'a'}>{text(r, 'right')}</td>
              </tr>
            )
          }
          if (r.change === null) return <tr key={i}>{n(r.a)}{n(r.b)}<td>{r.right || ' '}</td></tr>
          return (
            <Fragment key={i}>
              {r.left !== null && <tr {...mark}>{n(r.a)}{n(null)}<td className="d"><span className="sr-only">Removed: </span>{text(r, 'left')}</td></tr>}
              {r.right !== null && <tr {...(r.left === null ? mark : {})}>{n(null)}{n(r.b)}<td className="a"><span className="sr-only">Added: </span>{text(r, 'right')}</td></tr>}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}
