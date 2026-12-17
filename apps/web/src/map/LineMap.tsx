/** The line map: version tree and timeline scrubber in one control. */
import { diff, type History, readable } from '@rootline/core'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, cx, Tip } from '../ui/index.tsx'
import { describeVersion } from './describe.ts'
import { layoutMap, litIn, type MapLayout, pick, step, stopsIn, type View, xOf } from './layout.ts'

const ROW = 42
const TOP = 34
const EDGE = 28
const CLOSEST = 60
const COLOURS = 6

export interface MapTarget { preview(id: number): void; land(id: number): void; cancelPreview(): void; focus(): void }

export interface MapMarks {
  /** Versions to light up. The other stops fade. */
  lit?: ((version: number) => boolean) | undefined
  /** Short names for stops, such as A and B while comparing. */
  tags?: ReadonlyMap<number, string> | undefined
}
const NO_TAGS: ReadonlyMap<number, string> = new Map()

export const lineColour = (h: History, line: number) => `var(--line-${(h.lines().indexOf(line) % COLOURS) + 1})`

export function when(time: number): string {
  const d = new Date(time)
  const clock = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? clock : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${clock}`
}

const rowY = (row: number) => TOP + row * ROW

/** Keeps the view on the document, with a little room at both ends. */
function clamp({ from, pxPerVersion, width }: View, size: number): View {
  const px = Math.min(CLOSEST, Math.max(pxPerVersion, Math.min(CLOSEST, (width - 2 * EDGE) / Math.max(1, size - 1))))
  const least = -EDGE / px
  const most = Math.max(least, size - 1 - (width - EDGE) / px)
  return { from: Math.min(most, Math.max(least, from)), pxPerVersion: px, width }
}

function linkPath(x1: number, y1: number, x2: number, y2: number, merge: boolean): string {
  const bend = Math.min(Math.abs(y2 - y1), Math.max(0, x2 - x1))
  return merge ? `M${x1} ${y1}H${x2 - bend}L${x2} ${y2}` : `M${x1} ${y1}L${x1 + bend} ${y2}H${x2}`
}

export function LineMap({ history: h, revision, shown, target, actions, marks, inPage = false }: {
  history: History
  /** Changes whenever the history does. */
  revision: number
  shown: number
  target: MapTarget
  actions?: ReactNode
  marks?: MapMarks | undefined
  /** Inside a page that scrolls: the plain wheel belongs to the page. */
  inPage?: boolean
}) {
  const { lit, tags = NO_TAGS } = marks ?? {}
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const layout: MapLayout = useMemo(() => layoutMap(h), [h, revision])
  const size = h.size
  const [raw, setView] = useState<View>({ from: Infinity, pxPerVersion: CLOSEST, width: 0 })
  const view = clamp(raw, size)
  const now = useRef({ view, layout, shown })
  now.current = { view, layout, shown }
  /** Whether the newest writing should stay in sight. False once the user has looked elsewhere. */
  const follow = useRef(true)
  const [hover, setHover] = useState<{ id: number; x: number; y: number; count: number } | null>(null)

  const keep = useMemo(() => new Set([shown, h.head.id, ...h.bookmarks().map((b) => b.id), ...tags.keys()]), [h, revision, shown, tags])
  const stops = view.width > 0 ? stopsIn(layout, view, keep) : []
  const stopsRef = useRef(stops)
  stopsRef.current = stops

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setView((v) => ({ ...v, width: el.clientWidth }))
    measure()
    const o = new ResizeObserver(measure)
    o.observe(el)
    return () => o.disconnect()
  }, [])

  const reveal = useCallback((id: number) => {
    const { h: current, rowOf } = now.current.layout
    const el = box.current!
    const y = rowY(rowOf.get(current.lineOf(id))!)
    if (y < el.scrollTop + TOP) el.scrollTop = y - TOP
    else if (y > el.scrollTop + el.clientHeight - 18) el.scrollTop = y - el.clientHeight + 18
    setView((v) => {
      const c = clamp(v, current.size)
      const x = xOf(c, id)
      if (x >= EDGE && x <= c.width - EDGE) return v
      return { ...c, from: id - (x < EDGE ? EDGE : c.width - EDGE) / c.pxPerVersion }
    })
  }, [])

  useEffect(() => { if (follow.current) reveal(h.head.id) }, [h, revision, reveal])

  /** Moves the view because the user asked to. */
  const look = useCallback((change: (v: View) => View) => setView((v) => {
    const { h: current } = now.current.layout
    const next = clamp(change(clamp(v, current.size)), current.size)
    const x = xOf(next, current.head.id)
    follow.current = x >= 0 && x <= next.width
    return next
  }), [])

  const zoom = useCallback((factor: number, at?: number) => look((v) => {
    const x = at ?? Math.min(v.width, Math.max(0, xOf(v, now.current.shown)))
    const { pxPerVersion } = clamp({ ...v, pxPerVersion: v.pxPerVersion * factor }, now.current.layout.h.size)
    return { ...v, pxPerVersion, from: v.from + x / v.pxPerVersion - x / pxPerVersion }
  }), [look])
  const fit = () => look((v) => ({ ...v, pxPerVersion: 0, from: -Infinity }))

  // React attaches wheel listeners as passive, which cannot stop the page from zooming.
  useEffect(() => {
    const el = svg.current!
    const onWheel = (e: WheelEvent) => {
      setHover(null)
      const across = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)
      // With more rows than fit, the plain wheel scrolls them; Ctrl and the wheel still zooms.
      if (inPage && !across && !e.ctrlKey) return
      if (!across && !e.ctrlKey && box.current!.scrollHeight > box.current!.clientHeight + 1) return
      e.preventDefault()
      const sideways = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX
      if (across) look((v) => ({ ...v, from: v.from + sideways / v.pxPerVersion }))
      else zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - el.getBoundingClientRect().left)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [look, zoom, inPage])

  // ------------------------------------------------------------ dragging

  const drag = useRef<{ clientX: number; clientY: number; frame: number; id: number | null } | null>(null)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const targetRef = useRef(target)
  targetRef.current = target

  const at = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const find = (p: { x: number; y: number }) => pick(stopsRef.current, now.current.view, p.x, p.y - TOP, ROW)

  const endDrag = useCallback((how: 'land' | 'cancel') => {
    const d = drag.current
    if (!d) return
    cancelAnimationFrame(d.frame)
    drag.current = null
    if (how === 'cancel') targetRef.current.cancelPreview()
    else if (d.id !== null) targetRef.current.land(d.id)
  }, [])

  /** Once per frame while dragging: at most one version is shown, however fast the pointer moves. */
  const tick = useCallback(() => {
    const d = drag.current
    if (!d) return
    const { width } = now.current.view
    const p = at(d)
    const pull = p.x < EDGE ? p.x - EDGE : p.x > width - EDGE ? p.x - (width - EDGE) : 0
    if (pull) look((v) => ({ ...v, from: v.from + pull / 2 / v.pxPerVersion }))
    const b = box.current!.getBoundingClientRect()
    if (d.clientY < b.top + 8) box.current!.scrollTop -= 6
    else if (d.clientY > b.bottom - 8) box.current!.scrollTop += 6
    const id = find(p)
    if (id !== null && id !== d.id) {
      d.id = id
      targetRef.current.preview(id)
    }
    d.frame = requestAnimationFrame(tick)
  }, [look])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !drag.current) return
      e.preventDefault()
      e.stopPropagation()
      endDrag('cancel')
    }
    addEventListener('keydown', onKey, true)
    return () => {
      removeEventListener('keydown', onKey, true)
      clearTimeout(hoverTimer.current)
      endDrag('cancel')
    }
  }, [endDrag])

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const p = at(e)
    fingers.current.set(e.pointerId, p)
    e.currentTarget.setPointerCapture(e.pointerId)
    clearTimeout(hoverTimer.current)
    setHover(null)
    if (fingers.current.size > 1) return endDrag('cancel') // a pinch, not a drag
    drag.current = { clientX: e.clientX, clientY: e.clientY, frame: 0, id: null }
    tick()
  }
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = at(e)
    if (fingers.current.size === 2 && fingers.current.has(e.pointerId)) {
      const [a, b] = [...fingers.current.values()]
      const before = Math.abs(a!.x - b!.x)
      fingers.current.set(e.pointerId, p)
      const [c, d] = [...fingers.current.values()]
      if (before > 8) zoom(Math.abs(c!.x - d!.x) / before, (c!.x + d!.x) / 2)
      return
    }
    if (drag.current) {
      drag.current.clientX = e.clientX
      drag.current.clientY = e.clientY
      return
    }
    clearTimeout(hoverTimer.current)
    if (e.pointerType === 'touch') return
    const { clientX, clientY } = e
    hoverTimer.current = setTimeout(() => {
      const id = find(p)
      const stop = stopsRef.current.find((s) => id !== null && s.versions.includes(id))
      const near = id !== null && stop && Math.abs(xOf(now.current.view, id) - p.x) < 16 && Math.abs(rowY(stop.row) - p.y) < 16
      setHover(near ? { id, x: clientX, y: clientY, count: stop.versions.length } : null)
    }, 150)
  }
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    fingers.current.delete(e.pointerId)
    if (!drag.current) return
    const id = find(at(e))
    if (id !== null) drag.current.id = id
    endDrag('land')
    // So that typing works straight away. On a touch screen this would open the keyboard.
    if (e.pointerType === 'mouse') target.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const dir = ({ ArrowLeft: 'back', ArrowRight: 'forward', ArrowUp: 'up', ArrowDown: 'down', Home: 'start', End: 'end' } as const)[e.key]
    if (dir) {
      const id = step(layout, shown, dir)
      target.land(id)
      reveal(id)
    } else if (e.key === '+' || e.key === '=') zoom(1.5)
    else if (e.key === '-') zoom(1 / 1.5)
    else if (e.key === '0') fit()
    else return
    e.preventDefault()
  }

  // ------------------------------------------------------------ drawing

  const v = h.version(shown)
  const line = h.lineName(h.lineOf(shown))
  const summary = useMemo(() => describeVersion(h, shown), [h, revision, shown])
  const height = TOP + (layout.rows - 1) * ROW + 30

  const visible = (a: number, b: number) => xOf(view, b) > -20 && xOf(view, a) < view.width + 20
  const labels: ReactNode[] = []
  const taken = new Map<number, number>()
  for (const [l, ids] of layout.members) {
    const first = ids[0]!
    const last = ids.at(-1)!
    if (!visible(first, last)) continue
    const row = layout.rowOf.get(l)!
    const name = h.lineName(l)
    const x = Math.max(8, xOf(view, first) - 6)
    const right = x + name.length * 7.5
    // A name that would run into its neighbour or off its line's end is left to the hover card.
    if (x < (taken.get(row) ?? 0) || (layout.members.size > 1 && x > xOf(view, last) + 60)) continue
    taken.set(row, right + 10)
    // Above the line, where no branch leaves; below it if a bookmark's flag is in the way.
    const flagged = h.bookmarks().some((b) => h.lineOf(b.id) === l && xOf(view, b.id) > x - 90 && xOf(view, b.id) < right + 6)
    labels.push(<text key={l} x={x} y={rowY(row) + (flagged ? 24 : lit ? -19 : -14)} className="text-[13px] font-semibold" fill={lineColour(h, l)} stroke="var(--bg)" strokeWidth={4} paintOrder="stroke">{name}</text>)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-1.5">
        <div className={cx('flex min-w-0 flex-1 items-baseline gap-x-4', inPage ? 'max-sm:gap-x-2 sm:flex-wrap' : 'flex-wrap')} data-testid="where">
          <span className={cx('font-mono', inPage && 'whitespace-nowrap')}>Version {shown}</span>
          <strong className={cx('truncate font-semibold', inPage && 'max-sm:hidden')}>{v.label ?? summary}</strong>
          <span className={cx('text-soft', inPage && 'max-sm:hidden')}>{when(v.updatedAt)}, {line}</span>
        </div>
        <div className="flex items-center">
          {actions}
          <Tip text="Zoom out"><Button kind="quiet" icon aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}><Minus size={16} /></Button></Tip>
          <Tip text="Show the whole history"><Button kind="quiet" icon aria-label="Show the whole history" onClick={fit}><Maximize2 size={15} /></Button></Tip>
          <Tip text="Zoom in"><Button kind="quiet" icon aria-label="Zoom in" onClick={() => zoom(1.5)}><Plus size={16} /></Button></Tip>
        </div>
      </div>
      <div ref={box} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <svg
          ref={svg} width="100%" height={height} tabIndex={0} role="slider" aria-label="History" aria-orientation="horizontal"
          aria-valuemin={0} aria-valuemax={size - 1} aria-valuenow={shown} aria-valuetext={`Version ${shown}, ${v.label ?? summary}, ${line}`}
          className="block min-h-full cursor-grab touch-pan-y select-none active:cursor-grabbing -outline-offset-2"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
          onPointerCancel={(e) => { fingers.current.delete(e.pointerId); endDrag('cancel') }}
          onPointerLeave={() => { clearTimeout(hoverTimer.current); setHover(null) }}
          onKeyDown={onKeyDown}
        >
          <g fill="none" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round">
            {layout.links.filter((k) => visible(k.from, k.to)).map((k) => {
              const own = h.lineOf(k.merge ? k.from : k.to)
              const y = (id: number) => rowY(layout.rowOf.get(h.lineOf(id))!)
              return <path key={`${k.from}-${k.to}`} stroke={lineColour(h, own)} d={linkPath(xOf(view, k.from), y(k.from), xOf(view, k.to), y(k.to), k.merge)} />
            })}
            {[...layout.members].filter(([, ids]) => visible(ids[0]!, ids.at(-1)!)).map(([l, ids]) => (
              <path key={l} stroke={lineColour(h, l)} d={`M${Math.max(-20, xOf(view, ids[0]!))} ${rowY(layout.rowOf.get(l)!)}H${Math.min(view.width + 20, xOf(view, ids.at(-1)!))}`} />
            ))}
          </g>
          {labels}
          {stops.map((s) => {
            const id = s.versions[0]!
            const current = id === shown && s.versions.length === 1
            const merge = s.versions.length === 1 && h.version(id).parents.length > 1
            const label = s.versions.length === 1 ? h.version(id).label : undefined
            const y = rowY(s.row)
            const on = lit && litIn(s, lit)
            const tag = s.versions.length === 1 ? tags.get(id) : undefined
            const r = current ? 11 : merge ? 8 : s.versions.length > 1 ? 4 : 5.5
            return (
              <g key={`${s.row}:${id}`}>
                {on && <circle data-lit cx={s.x} cy={y} r={r + 5} fill="var(--find)" stroke="var(--ink)" strokeWidth={1.5} />}
                {label !== undefined && (
                  <g>
                    <path d={`M${s.x} ${y}V${y - 24}h9l-3 4 3 4h-9`} fill="var(--ink)" stroke="var(--ink)" strokeWidth={1.5} strokeLinejoin="round" />
                    <text x={s.x + 13} y={y - 15} className="text-[12px]" fill="var(--ink)">{label.length > 18 ? `${label.slice(0, 17)}…` : label}</text>
                  </g>
                )}
                <circle
                  cx={s.x} cy={y} r={r} opacity={lit && !on && !current ? 0.45 : 1}
                  fill={current || s.versions.length > 1 ? 'var(--ink)' : 'var(--sheet)'} stroke={current ? 'var(--sheet)' : 'var(--ink)'} strokeWidth={2.5}
                />
                {current && id < 1000 && <text x={s.x} y={y + 3.5} textAnchor="middle" className="font-mono text-[10px]" fill="var(--bg)">{id}</text>}
                {tag !== undefined && (
                  <g data-tag={tag}>
                    <rect x={s.x - 7 - tag.length * 3.5} y={y + 13} width={14 + tag.length * 7} height={18} rx={5} fill="var(--ink)" />
                    <text x={s.x} y={y + 26.5} textAnchor="middle" className="text-[12px] font-semibold" fill="var(--bg)">{tag}</text>
                  </g>
                )}
              </g>
            )
          })}
        </svg>
      </div>
      {hover && hover.id < size && <HoverCard h={h} {...hover} />}
    </div>
  )
}

function HoverCard({ h, id, x, y, count }: { h: History; id: number; x: number; y: number; count: number }) {
  const v = h.version(id)
  const parent = h.parent(id)
  const changes = parent === null ? [] : readable(h, parent, diff(h, parent, id)).slice(0, 3)
  const part = (version: number, from: number, to: number) => {
    const text = h.version(version).rope.slice(from, Math.min(to, from + 80)).replace(/\s+/g, ' ')
    return to - from > 80 ? `${text}…` : text
  }
  return (
    <div
      role="tooltip" className="pointer-events-none fixed z-50 w-72 rounded-panel border border-line bg-sheet p-3 text-sm shadow-float pop"
      style={{ left: Math.min(innerWidth - 300, Math.max(12, x - 144)), bottom: innerHeight - y + 18 }}
    >
      <div className="font-semibold">{v.label ?? describeVersion(h, id)}</div>
      <div className="text-soft">Version {id}, {when(v.updatedAt)}, {h.lineName(h.lineOf(id))}</div>
      {count > 1 && <div className="text-soft">{count} versions here. Zoom in to tell them apart.</div>}
      {changes.map((c) => (
        <div key={c.bFrom} className="mt-1.5 break-words">
          {c.aTo > c.aFrom && <del className="bg-del">{part(parent!, c.aFrom, c.aTo)}</del>}{' '}
          {c.bTo > c.bFrom && <ins className="bg-add">{part(id, c.bFrom, c.bTo)}</ins>}
        </div>
      ))}
    </div>
  )
}
