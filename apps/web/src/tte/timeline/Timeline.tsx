import type { Project } from '@rootline/core'
import { ChevronsDownUp, FastForward, Filter, Minus, Pause, Play, Plus, Rewind, SkipBack, SkipForward } from 'lucide-react'
import { type KeyboardEvent, memo, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Tip } from '../../ui/index.tsx'
import { clock, moment } from '../format.ts'
import { describe } from './describe.ts'
import { nearest, place, type Placed, ticks, zoomLimits } from './place.ts'
import type { Steps } from './steps.ts'

const TOP = 42
const ROW = 36
const FOOT = 24
const MOST_ROWS = 4
const MARGIN = 300

export interface Tag { entry: number; text: string }

/**
 * The project's history, drawn. It only asks to see moments (`onLook`); going there is
 * decided elsewhere. `shown` is on screen, `head` is where work goes on.
 */
export function Timeline({ project, steps, shown, head, file, only, onOnly, onLook, onLive, tags, runs, actions, playing, onPlay, speed, onSpeed }: {
  project: Project; steps: Steps; shown: number; head: number
  /** The file in the editor, for the filter. */
  file: { file: number; name: string } | null
  only: number | null; onOnly(file: number | null): void
  onLook(entry: number): void; onLive(): void
  tags?: readonly Tag[] | undefined
  /** Whether the code of an entry ended without an error when it was last run. */
  runs?: ReadonlyMap<number, boolean> | undefined
  actions?: ReactNode
  playing: 0 | 1 | -1; onPlay(direction: 0 | 1 | -1): void
  speed: number; onSpeed(): void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [from, setFrom] = useState(0)
  const [hover, setHover] = useState<{ entry: number; x: number } | null>(null)
  const drag = useRef<{ x: number; y: number; frame: number } | null>(null)
  const limits = useMemo(() => zoomLimits(steps.groups, width), [steps, width])
  const placed = useMemo(() => place(project, steps.groups, width, Math.max(limits[0], zoom)), [project, steps, width, zoom, limits])
  const latest = useRef({ placed, onLook, steps, shown })
  latest.current = { placed, onLook, steps, shown }

  useLayoutEffect(() => {
    const el = box.current!
    const seen = new ResizeObserver(() => setWidth(el.clientWidth))
    seen.observe(el)
    setWidth(el.clientWidth)
    return () => seen.disconnect()
  }, [])

  // The shown moment stays in sight, except while the pointer itself moves it.
  const x = placed.xOf(shown)
  useEffect(() => {
    const el = box.current!
    if (drag.current || width === 0) return
    if (x < el.scrollLeft + 60 || x > el.scrollLeft + width - 60) el.scrollLeft = x - width * (shown === head ? 0.85 : 0.5)
  }, [x, width, shown, head])

  // Not through React: the page must be told that the wheel is used here.
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        setZoom((z) => Math.min(4, Math.max(limits[0], z * Math.exp(-e.deltaY / 400))))
      } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
        e.preventDefault()
        el.scrollLeft += e.deltaY
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [limits])

  const entryAt = (clientX: number, clientY: number) => {
    const el = box.current!
    const r = el.getBoundingClientRect()
    const row = Math.round((clientY - r.top + el.scrollTop - TOP) / ROW)
    return nearest(latest.current.placed, clientX - r.left + el.scrollLeft, Math.max(0, Math.min(latest.current.placed.rows - 1, row)))
  }
  /** Once a frame while dragging: follows the pointer, and scrolls when it is near an edge. */
  const follow = () => {
    const d = drag.current
    if (!d) return
    const el = box.current!
    const r = el.getBoundingClientRect()
    const past = d.x < r.left + 48 ? d.x - r.left - 48 : d.x > r.right - 48 ? d.x - r.right + 48 : 0
    if (past) el.scrollLeft += past / 3
    const entry = entryAt(d.x, d.y)
    if (entry !== latest.current.shown) latest.current.onLook(entry)
    d.frame = requestAnimationFrame(follow)
  }
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    onPlay(0)
    setHover(null)
    drag.current = { x: e.clientX, y: e.clientY, frame: 0 }
    follow()
  }
  const move = (e: PointerEvent) => {
    if (drag.current) return void Object.assign(drag.current, { x: e.clientX, y: e.clientY })
    if (e.pointerType !== 'mouse') return
    const entry = entryAt(e.clientX, e.clientY)
    const at = placed.xOf(entry)
    const el = box.current!
    const px = e.clientX - el.getBoundingClientRect().left + el.scrollLeft
    setHover(Math.abs(at - px) < 14 ? { entry, x: at - el.scrollLeft } : null)
  }
  const up = () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame)
    drag.current = null
  }
  useEffect(() => up, [])

  const go = (entry: number | null) => {
    onPlay(0)
    if (entry !== null) onLook(entry)
  }
  const byRow = (by: 1 | -1) => {
    const row = placed.lines.find((l) => l.id === project.lineOf(shown))!.row + by
    if (row < 0 || row >= placed.rows) return
    const entry = nearest(placed, x, row)
    // Straight above or below there may be no other line yet: then its first step.
    const line = placed.lines.find((l) => l.row === row)!
    go(project.lineOf(entry) === project.lineOf(shown) ? placed.steps.get(line.id)!.ids[0]! : entry)
  }
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const single = e.shiftKey
    const act: Record<string, () => void> = {
      ArrowLeft: () => go(steps.go(shown, -1, { single, file: only })),
      ArrowRight: () => go(steps.go(shown, 1, { single, file: only })),
      ArrowUp: () => byRow(-1),
      ArrowDown: () => byRow(1),
      Home: () => go(0),
      End: () => { onPlay(0); onLive() },
      ' ': () => onPlay(playing ? 0 : 1),
      '+': () => setZoom((z) => Math.min(4, z * 1.4)),
      '-': () => setZoom((z) => Math.max(limits[0], z / 1.4)),
    }
    const run = act[e.key]
    if (!run) return
    e.preventDefault()
    run()
  }

  const past = shown !== head
  const group = steps.of(shown)
  const { plus, minus } = steps.lines(group)
  const label = past ? clock(project.version(shown).updatedAt) : 'LIVE'
  const wide = label.length * 6.8 + 16
  const height = TOP + (Math.min(placed.rows, MOST_ROWS) - 1) * ROW + 22 + FOOT
  const full = TOP + (placed.rows - 1) * ROW + 22 + FOOT
  const row = placed.lines.find((l) => l.id === project.lineOf(shown))?.row ?? 0
  const said = `${past ? moment(project.version(shown).updatedAt) : 'Live'}, ${describe(project, group)}`
  const colour = past ? 'var(--time)' : 'var(--track)'

  return (
    <section className={`time ${past ? 'past' : ''}`} aria-label="Timeline">
      <div className="ctl">
        <Tip text="Play backward"><button type="button" className="ic wide" aria-label={playing === -1 ? 'Pause' : 'Play backward'} disabled={shown === 0} onClick={() => onPlay(playing === -1 ? 0 : -1)}>{playing === -1 ? <Pause size={16} /> : <Rewind size={16} />}</button></Tip>
        <Tip text="Previous change"><button type="button" className="ic" aria-label="Previous change" disabled={shown === 0} onClick={() => go(steps.go(shown, -1, { file: only }))}><SkipBack size={16} /></button></Tip>
        <Tip text="Play"><button type="button" className="ic" aria-label={playing === 1 ? 'Pause' : 'Play'} disabled={project.size < 2} onClick={() => onPlay(playing === 1 ? 0 : 1)}>{playing === 1 ? <Pause size={17} /> : <Play size={17} />}</button></Tip>
        <Tip text="Next change"><button type="button" className="ic" aria-label="Next change" disabled={steps.go(shown, 1) === null} onClick={() => go(steps.go(shown, 1, { file: only }))}><SkipForward size={16} /></button></Tip>
        <Tip text="Speed"><button type="button" className="ic speed wide" aria-label={`Speed: ${speed} times`} onClick={onSpeed}><FastForward size={13} />{speed}×</button></Tip>
        <p className="now"><b>{past ? moment(project.version(shown).updatedAt) : 'Live'}</b> <span>{describe(project, group)}</span> <Count plus={plus} minus={minus} /></p>
        <span className="right">
          {actions}
          {file && <Tip text={only === null ? `Only changes to ${file.name}` : 'All changes'}><button type="button" className="ic wide" aria-label="Only changes to the open file" aria-pressed={only !== null} onClick={() => onOnly(only === null ? file.file : null)}><Filter size={15} /></button></Tip>}
          <Tip text="Zoom out"><button type="button" className="ic wide" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(limits[0], z / 1.4))}><Minus size={15} /></button></Tip>
          <Tip text="Zoom in"><button type="button" className="ic wide" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, Math.max(limits[0], z) * 1.4))}><Plus size={15} /></button></Tip>
          <Tip text="See all of it"><button type="button" className="ic wide" aria-label="See all of it" onClick={() => setZoom(limits[0])}><ChevronsDownUp size={15} className="rotate-90" /></button></Tip>
        </span>
      </div>
      <div className="relative">
        <div
          className="line" ref={box} style={{ height }} role="slider" tabIndex={0} aria-label="Timeline" aria-valuemin={0} aria-valuemax={project.size - 1} aria-valuenow={shown} aria-valuetext={said}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)} onKeyDown={key}
          onScroll={(e) => { const at = Math.floor(e.currentTarget.scrollLeft / MARGIN) * MARGIN; setHover(null); if (at !== from) setFrom(at) }}
        >
          <div style={{ width: placed.width, height: full, position: 'relative' }}>
            {width > 0 && <Track placed={placed} project={project} height={full} from={from - MARGIN} to={from + width + 2 * MARGIN} only={only} runs={runs} />}
            <svg className="top-layer" width={placed.width} height={full} aria-hidden="true">
              <Way placed={placed} project={project} shown={shown} />
              {tags?.map((t) => <g key={t.text} transform={`translate(${placed.xOf(t.entry)} ${TOP + placed.lines.find((l) => l.id === project.lineOf(t.entry))!.row * ROW})`}><circle r={9} fill="var(--time)" /><text className="tag" textAnchor="middle" y={4}>{t.text}</text></g>)}
              <g transform={`translate(${x} 0)`} data-testid="playhead">
                <path d={`M0 20V${full}`} stroke={colour} strokeWidth={2} />
                <rect x={-wide / 2} y={2} width={wide} height={19} rx={4} fill={past ? 'var(--time)' : 'var(--btn)'} />
                <text className="head" textAnchor="middle" y={16}>{label}</text>
                <circle cy={TOP + row * ROW} r={6} fill={colour} stroke="var(--bg)" strokeWidth={2} />
              </g>
            </svg>
          </div>
        </div>
        {hover && <Card project={project} steps={steps} entry={hover.entry} ran={runs?.get(hover.entry)} x={Math.max(130, Math.min(width - 130, hover.x))} />}
      </div>
    </section>
  )
}

export function Count({ plus, minus }: { plus: number; minus: number }) {
  return <span className="num">{plus > 0 && <i><span className="sr-only">added </span>+{plus}</i>}{minus > 0 && <u><span className="sr-only">removed </span>−{minus}</u>}</span>
}

function Card({ project, steps, entry, x, ran }: { project: Project; steps: Steps; entry: number; x: number; ran: boolean | undefined }) {
  const g = steps.of(entry)
  const { plus, minus } = steps.lines(g)
  const name = project.version(g.last).label
  return (
    <div className="hover" style={{ left: x }} aria-hidden="true">
      <b>{moment(g.to)}</b> <Count plus={plus} minus={minus} />
      <span>{describe(project, g)}</span>
      {name && <span className="snap">{name}</span>}
      {g.steps > 1 && <small>{g.steps} steps</small>}
      {ran !== undefined && <small>{ran ? 'Ran without an error' : 'Ran with an error'}</small>}
    </div>
  )
}

const y = (row: number) => TOP + row * ROW
const curve = (x0: number, r0: number, x1: number, r1: number) => `M${x0} ${y(r0)}C${x0 + 18} ${y(r0)} ${x0 + 8} ${y(r1)} ${Math.max(x0 + 26, x1 - 4)} ${y(r1)}H${x1}`

/** Lines, points and times. Drawn again only when the history, the zoom or the visible part changes. */
const Track = memo(function Track({ placed, project, height, from, to, only, runs }: { placed: Placed; project: Project; height: number; from: number; to: number; only: number | null; runs: ReadonlyMap<number, boolean> | undefined }) {
  const seen = (x: number) => x >= from && x <= to
  return (
    <svg width={placed.width} height={height} aria-hidden="true">
      {[...runs ?? []].map(([entry, ok]) => { const x = placed.xOf(entry); return seen(x) && <Ran key={`run ${entry}`} x={x + 9} y={y(rowOf(placed, project.lineOf(entry))) - 10} ok={ok} /> })}
      {ticks(placed).filter((t) => seen(t.x)).map((t) => <g key={t.x}><path d={`M${t.x} 26V${height - FOOT + 4}`} stroke="var(--line)" /><text x={t.x} y={height - 7} textAnchor="middle">{t.text}</text></g>)}
      {placed.lines.map((l) => {
        const fork = l.fork === null ? null : placed.lines.find((k) => k.id === placed.parentLine.get(l.id))!
        const colour = l.row === 0 ? 'var(--track)' : 'var(--violet)'
        return (
          <g key={l.id}>
            <path d={fork ? curve(l.from, fork.row, l.to, l.row) : `M${l.from} ${y(l.row)}H${l.to}`} fill="none" stroke={colour} strokeWidth={3} opacity={0.4} strokeLinecap="round" />
            {l.row === 0 ? <text className="name" x={14} y={y(0) + 4}>{l.name}</text> : <text className="name" x={l.to + 14} y={y(l.row) + 4}>{l.name.length > 12 ? `${l.name.slice(0, 11)}…` : l.name}</text>}
          </g>
        )
      })}
      {placed.points.filter((p) => seen(p.x)).map(({ group: g, x, row }) => {
        const e = project.version(g.last)
        const size = (n: number) => (n === 0 ? 0 : Math.min(13, 2 + Math.log2(1 + n) * 1.3))
        const [up, down] = [size(g.inserted), size(g.deleted)]
        const dim = only !== null && !(g.kind === 'edit' ? g.file === only : e.changes.some((c) => c.file === only))
        return (
          <g key={g.first} transform={`translate(${x} ${y(row)})`} opacity={dim ? 0.25 : 1} data-entry={g.last}>
            {up > 0 && <path d={`M0 -8v${-up}`} stroke="var(--add)" strokeWidth={3} strokeLinecap="round" />}
            {down > 0 && <path d={`M0 8v${down}`} stroke="var(--del)" strokeWidth={3} strokeLinecap="round" />}
            {e.label !== undefined ? <path d="M0 -8l8 8-8 8-8-8z" fill="var(--snap)" stroke="var(--bg)" strokeWidth={2} />
              : <circle r={g.kind === 'edit' ? 4 : 5} fill="var(--bg)" stroke={row === 0 ? 'var(--track)' : 'var(--violet)'} strokeWidth={2.5} />}
          </g>
        )
      })}
    </svg>
  )
})

const rowOf = (l: Placed, line: number) => l.lines.find((k) => k.id === line)?.row ?? 0

/** A tick or a cross beside a moment that was run. */
const Ran = ({ x, y, ok }: { x: number; y: number; ok: boolean }) => <path data-run={ok ? 'good' : 'bad'} d={ok ? `M${x - 4} ${y}l3 3 5-6` : `M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6`} fill="none" stroke={ok ? 'var(--add)' : 'var(--del)'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

/** The way from the start to the shown moment, in full colour. */
function Way({ placed, project, shown }: { placed: Placed; project: Project; shown: number }) {
  const parts: ReactNode[] = []
  for (let id: number | null = shown; id !== null;) {
    const line = placed.lines.find((l) => l.id === project.lineOf(id!))
    if (!line) break
    const fork = line.fork === null ? null : placed.lines.find((k) => k.id === placed.parentLine.get(line.id))!
    parts.push(<path key={line.id} d={fork ? curve(line.from, fork.row, placed.xOf(id), line.row) : `M${line.from} ${y(line.row)}H${placed.xOf(id)}`} fill="none" stroke={line.row === 0 ? 'var(--track)' : 'var(--violet)'} strokeWidth={3} strokeLinecap="round" style={{ mixBlendMode: 'normal' }} opacity={0.55} />)
    id = line.fork
  }
  return <>{parts}</>
}
