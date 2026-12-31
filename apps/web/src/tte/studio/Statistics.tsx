import type { Project } from '@rootline/core'
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { plural } from '../../ui/files.ts'
import type { Steps } from '../timeline/steps.ts'
import { type Bar, statsOf } from './stats.ts'

const n = (v: number) => v.toLocaleString('en')
export function duration(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return ms > 0 ? 'under 1 min' : '0 min'
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}
const FORMS = {
  day: new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  week: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  month: new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }),
}
const SHORT = { day: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }), week: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }), month: new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' }) }

/** What the recorded steps say about the work, on every branch. */
export function Statistics({ project, steps, onFile }: { project: Project; steps: Steps; onFile(file: number): void }) {
  const s = useMemo(() => statsOf(project), [project, steps])
  const said = (b: Bar) => `${s.unit === 'week' ? 'Week from ' : ''}${FORMS[s.unit].format(b.day)}`
  const top = s.files.slice(0, 10)
  const most = Math.max(1, ...top.map((f) => f.steps))
  const busiest = s.hours.indexOf(Math.max(...s.hours))
  if (s.steps === 0) return <p className="blank">Nothing has been changed yet. The numbers begin with your first edit.</p>
  return (
    <section className="stats" aria-label="Statistics" tabIndex={0}>
      <h2 className="sr-only">Statistics</h2>
      <dl className="tiles">
        <div><dt>Time spent</dt><dd>{duration(s.spent)}<small>Breaks of over 5 minutes are not counted</small></dd></div>
        <div><dt>Steps</dt><dd>{n(s.steps)}<small>{plural(s.branches, 'branch', 'branches')}, {plural(s.merges, 'merge')}, {plural(s.restores, 'restore')}, {plural(s.snapshots, 'snapshot')}</small></dd></div>
        <div><dt>Characters written</dt><dd>{n(s.written)}<small>{n(s.deleted)} deleted. Files you brought in are not counted</small></dd></div>
        <div><dt>Still there</dt><dd>{s.written === 0 ? '–' : `${Math.round((s.kept / s.written) * 100)}%`}<small>of the characters written are in the project now</small></dd></div>
      </dl>
      {s.days.length > 0 && (
        <Chart title={`Characters written and deleted per ${s.unit}`} {...(s.cut && { note: `The last ${s.days.length} months. Older work counts in the numbers above.` })} legend={s.deleted > 0 && <><span className="key up">Written</span><span className="key down">Deleted</span></>}
          bars={s.days.map((b) => ({ label: SHORT[s.unit].format(b.day), full: said(b), up: b.written, down: b.deleted, text: `${n(b.written)} written, ${n(b.deleted)} deleted` }))} head={['Date', 'Written', 'Deleted']} />
      )}
      <Chart title="Steps by hour of the day" note={`Most work began between ${busiest}:00 and ${busiest + 1}:00.`} bars={s.hours.map((v, h) => ({ label: h % 3 === 0 ? `${h}:00` : '', full: `${h}:00 to ${h + 1}:00`, up: v, down: 0, text: plural(v, 'step') }))} head={['Hour', 'Steps']} />
      {top.length > 0 && (
        <figure>
          <figcaption>Files that changed most</figcaption>
          <table className="files">
            <thead><tr><th scope="col">File</th><th scope="col">Steps</th><th scope="col">Written</th><th scope="col">Deleted</th></tr></thead>
            <tbody>{top.map((f) => <tr key={f.file}><th scope="row"><button type="button" onClick={() => onFile(f.file)} title="See its Code DNA">{f.path}</button>{!f.here && <small> deleted</small>}<i style={{ width: `${(f.steps / most) * 100}%` }} /></th><td>{n(f.steps)}</td><td>{n(f.written)}</td><td>{n(f.deleted)}</td></tr>)}</tbody>
          </table>
          {s.files.length > top.length && <p className="note">And {plural(s.files.length - top.length, 'more file')}.</p>}
        </figure>
      )}
    </section>
  )
}

interface Column { label: string; full: string; up: number; down: number; text: string }
const HEIGHT = 200
const LEFT = 48
const FOOT = 24

/** Bars up, and bars down where something was taken away. The same numbers are in a table below. */
function Chart({ title, legend, note, bars, head }: { title: string; legend?: ReactNode; note?: string; bars: Column[]; head: string[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  const [at, setAt] = useState<number | null>(null)
  useLayoutEffect(() => {
    const seen = new ResizeObserver(() => setWidth(box.current!.clientWidth))
    seen.observe(box.current!)
    return () => seen.disconnect()
  }, [])
  const two = head.length > 2
  const [up, down] = [round(Math.max(1, ...bars.map((b) => b.up))), two ? round(Math.max(0, ...bars.map((b) => b.down))) : 0]
  const room = HEIGHT - FOOT - 12
  const zero = 8 + (room * up) / (up + down)
  const y = (v: number) => zero - (v / (up + down)) * room
  const step = (width - LEFT) / bars.length
  const bar = Math.max(1, Math.min(28, step - 2))
  const x = (i: number) => LEFT + i * step + (step - bar) / 2
  const every = Math.ceil(56 / step)
  /** A bar with its far end rounded. */
  const shape = (i: number, v: number) => {
    const end = y(v)
    const h = Math.abs(end - zero)
    if (h === 0) return ''
    const r = Math.min(4, bar / 2, h)
    const d = v > 0 ? 1 : -1
    return `M${x(i)} ${zero}V${end + d * r}Q${x(i)} ${end} ${x(i) + r} ${end}H${x(i) + bar - r}Q${x(i) + bar} ${end} ${x(i) + bar} ${end + d * r}V${zero}Z`
  }
  const b = at === null ? null : bars[at]
  return (
    <figure>
      <figcaption>{title}{legend}</figcaption>
      {note && <p className="note">{note}</p>}
      <div className="relative" ref={box}>
        <svg
          width={width} height={HEIGHT} role="img" tabIndex={0} aria-label={`${title}. The arrow keys read out each bar. All numbers are in the table below.`}
          onPointerMove={(e) => { const i = Math.floor((e.clientX - box.current!.getBoundingClientRect().left - LEFT) / step); setAt(i >= 0 && i < bars.length ? i : null) }}
          onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const to = { ArrowRight: (at ?? -1) + 1, ArrowLeft: (at ?? bars.length) - 1, Home: 0, End: bars.length - 1 }[e.key]
            if (to === undefined) return
            e.preventDefault()
            setAt(Math.max(0, Math.min(bars.length - 1, to)))
          }}
        >
          {[up, 0, ...(down > 0 ? [-down] : [])].map((v) => <g key={v}><path d={`M${LEFT} ${y(v)}H${width}`} stroke="var(--line)" /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{short(Math.abs(v))}</text></g>)}
          {bars.map((c, i) => <g key={i} opacity={at === null || at === i ? 1 : 0.55}><path d={shape(i, c.up)} fill="var(--chart-1)" />{two && <path d={shape(i, -c.down)} fill="var(--chart-2)" />}{(two ? i % every === 0 : c.label && (i / 3) % Math.ceil(44 / (step * 3)) === 0) && <text x={x(i) + bar / 2} y={HEIGHT - 6} textAnchor="middle">{c.label}</text>}</g>)}
        </svg>
        <p role="status" className="sr-only">{b && `${b.full}: ${b.text}`}</p>
        {b && <div className="hover" aria-hidden="true" style={{ left: Math.max(110, Math.min(width - 110, x(at!) + bar / 2)), bottom: HEIGHT - 20 }}><b>{b.full}</b><span>{b.text}</span></div>}
      </div>
      <details><summary>Table</summary><table><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{bars.filter((c) => c.up + c.down > 0).map((c) => <tr key={c.full}><th scope="row">{c.full}</th><td>{n(c.up)}</td>{two && <td>{n(c.down)}</td>}</tr>)}</tbody></table></details>
    </figure>
  )
}

/** The next round number: 1, 2 or 5 with zeros. */
export function round(v: number): number {
  if (v <= 0) return 0
  const unit = 10 ** Math.floor(Math.log10(v))
  return [1, 2, 5, 10].map((k) => k * unit).find((k) => k >= v)!
}
const short = (v: number) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1e4 ? `${v / 1e3}K` : n(v))
