/**
 * Charts of the benchmark results, drawn as SVG. Each line keeps its colour, its own marker
 * shape and its name at its end, so colour is never the only way to tell them apart. Every
 * chart has the same numbers in a table below it.
 */
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { formatBytes, formatMs, METHOD_NAMES, METHOD_ORDER, type MethodName } from '../../../../packages/core/bench/compare/summary.ts'
import { logScale, type Point, type Series, spread } from './scale.ts'

const COLOUR: Record<MethodName, string> = { ours: 'var(--chart-1)', copies: 'var(--chart-2)', changes: 'var(--chart-3)', changes100: 'var(--chart-4)' }

/** Ring in the surface colour, so a marker stays readable where it crosses a line. */
export function Marker({ method, x, y, hollow = false, size = 5 }: { method: MethodName; x: number; y: number; hollow?: boolean; size?: number }) {
  const common = { fill: hollow ? 'var(--sheet)' : COLOUR[method], stroke: hollow ? COLOUR[method] : 'var(--sheet)', strokeWidth: 2 }
  const s = size
  if (method === 'ours') return <circle cx={x} cy={y} r={s} {...common} />
  if (method === 'copies') return <rect x={x - s} y={y - s} width={2 * s} height={2 * s} {...common} />
  if (method === 'changes') return <path d={`M${x} ${y - s * 1.25}L${x + s * 1.2} ${y + s}H${x - s * 1.2}Z`} {...common} />
  return <path d={`M${x} ${y - s * 1.3}L${x + s * 1.3} ${y}L${x} ${y + s * 1.3}L${x - s * 1.3} ${y}Z`} {...common} />
}

export function Legend({ methods = METHOD_ORDER }: { methods?: readonly MethodName[] }) {
  return (
    <ul aria-hidden="true" className="m-0! flex list-none flex-wrap gap-x-5 gap-y-1 p-0! text-[15px] text-soft">
      {methods.map((m) => <li key={m} className="m-0! flex items-center gap-2"><svg width="16" height="16"><Marker method={m} x={8} y={8} /></svg>{METHOD_NAMES[m]}</li>)}
    </ul>
  )
}

/** The width of the box it sits in, after the first drawing. Drawn first at a common width, so the page never jumps. */
function useWidth(initial = 640) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(initial)
  useLayoutEffect(() => {
    const o = new ResizeObserver(() => setWidth(box.current!.clientWidth))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  return [box, width] as const
}

const HEIGHT = 300
const PAD = { top: 16, right: 188, bottom: 40, left: 64 }

/** Versions across, a measure up; both scales grow by ten times a step. */
export function LineChart({ title, series, format, note }: { title: string; series: Series[]; format: (v: number) => string; note?: ReactNode }) {
  const [box, width] = useWidth()
  const narrow = width < 560
  const pad = { ...PAD, right: narrow ? 28 : PAD.right, left: narrow ? 56 : PAD.left }
  const all = series.flatMap((s) => s.points)
  const versions = [...new Set(all.map((p) => p.versions))].sort((a, b) => a - b)
  const [hover, setHover] = useState<number | null>(null)
  if (all.length === 0) return <p className="text-soft">No results yet.</p>
  const x = logScale([versions[0]!, versions.at(-1)!], [pad.left, width - pad.right])
  const y = logScale([Math.min(...all.map((p) => p.low)), Math.max(...all.map((p) => p.high))], [HEIGHT - pad.bottom, pad.top])
  const ends = series.filter((s) => s.points.length > 0)
  const labelY = spread(ends.map((s) => y(s.points.at(-1)!.value)), 17, [pad.top, HEIGHT - pad.bottom])
  const at = hover === null ? null : versions[hover]!
  const pick = (clientX: number) => {
    const left = box.current!.getBoundingClientRect().left
    let best = 0
    versions.forEach((v, i) => { if (Math.abs(x(v) - (clientX - left)) < Math.abs(x(versions[best]!) - (clientX - left))) best = i })
    setHover(best)
  }
  const onKey = (e: KeyboardEvent) => {
    const next = { ArrowRight: (hover ?? -1) + 1, ArrowLeft: (hover ?? versions.length) - 1, Home: 0, End: versions.length - 1, Escape: null }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setHover(next === null ? null : Math.max(0, Math.min(versions.length - 1, next)))
  }

  return (
    <figure className="mt-6">
      <figcaption className="font-semibold">{title}</figcaption>
      <div className="mt-2"><Legend methods={ends.map((s) => s.method)} /></div>
      <div ref={box} className="relative mt-2">
        <svg
          width={width} height={HEIGHT} role="img" aria-label={`${title}. The arrow keys read out the figures of each step. All numbers are in the table below.`} tabIndex={0}
          className="block touch-pan-y -outline-offset-2" onPointerMove={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)}
        >
          {y.ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12.5} fill="var(--soft)">{format(t)}</text>
            </g>
          ))}
          {versions.map((v) => <text key={v} x={x(v)} y={HEIGHT - pad.bottom + 22} textAnchor="middle" fontSize={12.5} fill="var(--soft)">{v.toLocaleString('en')}</text>)}
          <text x={(pad.left + width - pad.right) / 2} y={HEIGHT - 4} textAnchor="middle" fontSize={12.5} fill="var(--soft)">versions</text>
          {at !== null && <line x1={x(at)} x2={x(at)} y1={pad.top} y2={HEIGHT - pad.bottom} stroke="var(--soft)" />}
          {series.map((s) => (
            <g key={s.method}>
              {s.points.map((p) => p.high > p.low && <line key={p.versions} x1={x(p.versions)} x2={x(p.versions)} y1={y(p.low)} y2={y(p.high)} stroke={COLOUR[s.method]} strokeWidth={6} strokeLinecap="round" opacity={0.35} />)}
              <polyline points={s.points.map((p) => `${x(p.versions)},${y(p.value)}`).join(' ')} fill="none" stroke={COLOUR[s.method]} strokeWidth={2} strokeLinejoin="round" />
              {s.points.map((p) => <Marker key={p.versions} method={s.method} x={x(p.versions)} y={y(p.value)} hollow={p.calculated} />)}
            </g>
          ))}
          {!narrow && ends.map((s, i) => (
            <text key={s.method} x={x(s.points.at(-1)!.versions) + 14} y={labelY[i]! + 4.5} fontSize={13.5} fill="var(--ink)">{METHOD_NAMES[s.method]}</text>
          ))}
        </svg>
        {/* Always there, so that a screen reader announces what changes in it. */}
        <p role="status" className="sr-only">{at !== null && `${at.toLocaleString('en')} versions. ${series.flatMap((s) => s.points.filter((p) => p.versions === at).map((p) => `${METHOD_NAMES[s.method]}: ${format(p.value)}${p.calculated ? ' (calculated)' : ''}`)).join('. ')}.`}</p>
        {at !== null && (
          <div aria-hidden="true" data-testid="figures" className="pointer-events-none absolute top-2 z-10 min-w-48 rounded-panel border border-line bg-sheet p-2.5 text-sm shadow-float" style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}>
            <div className="mb-1 font-semibold">{at.toLocaleString('en')} versions</div>
            {series.map((s) => {
              const p = s.points.find((q) => q.versions === at)
              return p && <div key={s.method} className="flex items-center gap-2"><svg width="14" height="14" aria-hidden="true"><Marker method={s.method} x={7} y={7} size={4} hollow={p.calculated} /></svg><span className="mr-auto">{METHOD_NAMES[s.method]}</span><span className="font-mono">{format(p.value)}{p.calculated && '*'}</span></div>
            })}
          </div>
        )}
      </div>
      <Table title={title} series={series} format={format} />
      {note && <p className="mt-2 text-sm text-soft">{note}</p>}
    </figure>
  )
}

/** The same numbers as the chart above it, with the range of the runs. */
function Table({ title, series, format }: { title: string; series: Series[]; format: (v: number) => string }) {
  const versions = [...new Set(series.flatMap((s) => s.points.map((p) => p.versions)))].sort((a, b) => a - b)
  const cell = (p: Point | undefined) => {
    if (!p) return '–'
    const range = p.calculated ? '(calculated)' : format(p.high) !== format(p.low) && `(${format(p.low)} to ${format(p.high)})`
    return <>{format(p.value)}{range && <> <span className="block text-[13px] text-soft">{range}</span></>}</>
  }
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-soft">The numbers as a table</summary>
      <div className="overflow-x-auto" role="region" aria-label={`${title}, as a table`} tabIndex={0}>
        <table className="mt-2 w-full border-collapse whitespace-nowrap">
          <thead><tr><th scope="col" className="py-1 pr-4 text-left font-normal text-soft">Versions</th>{series.map((s) => <th key={s.method} scope="col" className="py-1 pr-0! pl-5! text-right! font-normal text-soft">{METHOD_NAMES[s.method]}</th>)}</tr></thead>
          <tbody>{versions.map((v) => (
            <tr key={v} className="border-t border-line">
              <th scope="row" className="py-1 pr-4 text-left font-mono font-normal">{v.toLocaleString('en')}</th>
              {series.map((s) => <td key={s.method} className="py-1 pl-5! text-right! font-mono">{cell(s.points.find((p) => p.versions === v))}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  )
}

export interface Place { method: MethodName; bytes: number; ms: number }

/** Memory across, time to open a version up: the trade-off in one picture. Lower left is better on both. */
export function TradeOff({ title, places, missing }: { title: string; places: Place[]; missing?: ReactNode }) {
  const [box, width] = useWidth()
  const [hover, setHover] = useState<MethodName | null>(null)
  if (places.length === 0) return null
  const pad = { top: 20, right: 24, bottom: 44, left: 64 }
  const x = logScale([Math.min(...places.map((p) => p.bytes)), Math.max(...places.map((p) => p.bytes))], [pad.left, width - pad.right])
  const y = logScale([Math.min(...places.map((p) => p.ms)), Math.max(...places.map((p) => p.ms))], [HEIGHT - pad.bottom, pad.top])
  const from = (p: Place) => `${METHOD_NAMES[p.method]}: ${formatBytes(p.bytes)}, opens a version in ${formatMs(p.ms)}`
  return (
    <figure className="mt-6">
      <figcaption className="font-semibold">{title}</figcaption>
      <p className="text-sm text-soft">Lower and further left is better on both counts.</p>
      <div ref={box} className="relative mt-2">
        <svg width={width} height={HEIGHT} role="img" aria-label={`${title}. ${places.map(from).join('. ')}.`} className="block">
          {x.ticks.map((t) => <g key={`x${t}`}><line x1={x(t)} x2={x(t)} y1={pad.top} y2={HEIGHT - pad.bottom} stroke="var(--line)" /><text x={x(t)} y={HEIGHT - pad.bottom + 18} textAnchor="middle" fontSize={12.5} fill="var(--soft)">{formatBytes(t)}</text></g>)}
          {y.ticks.map((t) => <g key={`y${t}`}><line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12.5} fill="var(--soft)">{formatMs(t)}</text></g>)}
          <text x={(pad.left + width - pad.right) / 2} y={HEIGHT - 6} textAnchor="middle" fontSize={12.5} fill="var(--soft)">memory for all versions</text>
          {places.map((p) => {
            const [px, py] = [x(p.bytes), y(p.ms)]
            const right = px < width - 190
            return (
              <g key={p.method} onPointerEnter={() => setHover(p.method)} onPointerLeave={() => setHover(null)}>
                <circle cx={px} cy={py} r={18} fill="transparent" />
                <Marker method={p.method} x={px} y={py} size={hover === p.method ? 7.5 : 6} />
                <text x={px + (right ? 14 : -14)} y={py + 4.5} textAnchor={right ? 'start' : 'end'} fontSize={13.5} fill="var(--ink)">{METHOD_NAMES[p.method]}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p role="status" className="mt-1! min-h-12 text-sm text-soft">{hover ? from(places.find((p) => p.method === hover)!) : 'Point at a mark for its figures.'}</p>
      {missing && <p className="mt-2 text-sm text-soft">{missing}</p>}
    </figure>
  )
}
