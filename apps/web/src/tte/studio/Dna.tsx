import type { Project, StoryPicture } from '@rootline/core'
import { type MouseEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { plural } from '../../ui/files.ts'
import { clock, moment } from '../format.ts'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { useTheme } from '../theme.ts'
import { FilePick } from './FilePick.tsx'
import { type Told, useStory } from './useStory.ts'

const FOOT = 26
const PAD = 16
const THICKEST = 13
/** Pictures are taken for at most this many moments. */
const COLUMNS = 240

type Colour = readonly [number, number, number]
const read = (name: string): Colour => {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Colour
}

/** Where everything is drawn. */
export function layoutOf(pictures: readonly StoryPicture[], width: number, height: number) {
  const step = (width - 2 * PAD) / Math.max(1, pictures.length)
  const most = pictures.reduce((n, p) => Math.max(n, p.ids.length), 1)
  return { step, bar: step < 7 ? step : Math.min(step * 0.55, 90), line: Math.min(THICKEST, (height - FOOT - PAD) / most) }
}

/** One file from its first line to now. A column is a moment, a strip is a line, and a colour is when it was last written. */
export function Dna({ project, steps, file, tip, shown, onFile, onLook }: { project: Project; steps: Steps; file: number | null; tip: number; shown: number; onFile(file: number): void; onLook(entry: number): void }) {
  const told = useStory(steps, file, tip, COLUMNS)
  if (file === null) return <p className="blank">This project has no files yet.</p>
  return (
    <section className="dna" aria-label="Code DNA">
      <header><h2 className="sr-only">Code DNA</h2><FilePick project={project} file={file} onFile={onFile} />
        <p className="legend"><span aria-hidden="true" className="ramp" />Older lines to newer ones. Each column is a moment, each strip a line.</p></header>
      {!told ? <p className="blank" role="status">Following every line</p> : told === 'failed' ? <p className="blank" role="alert">The lines of this file could not be followed. The file itself is not affected.</p> : told.points.length === 0 ? <p className="blank">This file is not on this branch.</p> : <Drawn project={project} steps={steps} file={file} shown={shown} told={told} onLook={onLook} />}
    </section>
  )
}

function Drawn({ project, steps, file, shown, told: { story, points }, onLook }: { project: Project; steps: Steps; file: number; shown: number; told: Told; onLook(entry: number): void }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hover, setHover] = useState<{ column: number; line: number; x: number; y: number } | null>(null)
  const theme = useTheme()
  const { pictures } = story
  useLayoutEffect(() => {
    const el = box.current!
    const seen = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }))
    seen.observe(el)
    return () => seen.disconnect()
  }, [])
  const at = useMemo(() => layoutOf(pictures, size.width, size.height), [pictures, size])
  /** The column for the moment on screen: the last one that had happened by then. */
  const here = pictures.findLastIndex((p) => points[p.at]!.moment <= shown)

  useEffect(() => {
    const el = canvas.current!
    if (size.width === 0) return
    const dense = devicePixelRatio || 1
    el.width = size.width * dense
    el.height = size.height * dense
    const g = el.getContext('2d')!
    g.scale(dense, dense)
    const [old, fresh] = [read('--time'), read('--track')]
    const rank = new Map(points.map((p, i) => [p.moment, points.length < 2 ? 1 : i / (points.length - 1)]))
    const colour = (written: number, alpha: number) => {
      const t = rank.get(written) ?? 1
      return `rgb(${old.map((c, i) => Math.round(c + (fresh[i]! - c) * t)).join(' ')} / ${alpha})`
    }
    const { step, bar, line } = at
    const x = (i: number) => PAD + i * step + (step - bar) / 2
    const gap = line > 3 ? 1 : 0
    pictures.forEach((p, i) => {
      // Ribbons to the next column, for lines that go on.
      const next = pictures[i + 1]
      if (next && step - bar >= 3) {
        const place = new Map(Array.from(next.ids, (id, n) => [id, n]))
        for (let n = 0; n < p.ids.length;) {
          const to = place.get(p.ids[n]!)
          if (to === undefined) { n++; continue }
          let run = 1
          while (n + run < p.ids.length && place.get(p.ids[n + run]!) === to + run && next.written[to + run] === next.written[to]) run++
          const [x0, x1, mid] = [x(i) + bar, x(i + 1), (x(i) + bar + x(i + 1)) / 2]
          const [a, b, h] = [PAD + n * line, PAD + to * line, run * line - gap]
          g.beginPath()
          g.moveTo(x0, a)
          g.bezierCurveTo(mid, a, mid, b, x1, b)
          g.lineTo(x1, b + h)
          g.bezierCurveTo(mid, b + h, mid, a + h, x0, a + h)
          g.fillStyle = colour(next.written[to]!, 0.22)
          g.fill()
          n += run
        }
      }
      for (let n = 0; n < p.written.length;) {
        let run = 1
        while (gap === 0 && n + run < p.written.length && p.written[n + run] === p.written[n]) run++
        g.fillStyle = colour(p.written[n]!, 1)
        g.fillRect(x(i), PAD + n * line, bar + (step < 7 ? 0.5 : 0), run * line - gap)
        n += run
      }
    })
    g.font = "11px 'Geist', system-ui, sans-serif"
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--mute')
    g.textAlign = 'center'
    let last = -Infinity
    let day = new Date().toDateString()
    pictures.forEach((p, i) => {
      const c = Math.min(size.width - 48, Math.max(48, PAD + (i + 0.5) * step))
      const d = new Date(project.version(points[p.at]!.moment).updatedAt)
      const other = d.toDateString() !== day
      if (c - last < (other ? 116 : 64)) return
      last = c
      day = d.toDateString()
      g.fillText(other ? moment(d.getTime()) : clock(d.getTime()), c, size.height - 8)
    })
  }, [pictures, points, size, at, theme, project])

  const placeOf = (e: MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    const drawn = layoutOf(pictures, r.width, r.height) // a click can come before the first drawing
    const [x, y] = [e.clientX - r.left, e.clientY - r.top]
    const column = Math.min(pictures.length - 1, Math.max(0, Math.floor((x - PAD) / drawn.step)))
    return { column, line: Math.floor((y - PAD) / drawn.line), x, y }
  }
  const p = hover && pictures[hover.column]
  const entry = p ? points[p.at]!.moment : 0
  const text = useMemo(() => (p ? project.history(file).text(points[p.at]!.version).split('\n') : []), [p, project, file, points])
  const written = p && hover.line >= 0 ? p.written[hover.line] : undefined
  const now = useMemo(() => {
    const all = project.history(file).text(points.at(-1)!.version).split('\n')
    return all.length > 1 && all.at(-1) === '' ? all.slice(0, -1) : all // the end of the last line is not a line
  }, [project, file, points])
  const lines = story.lines.slice(0, now.length)
  const often = lines.map((l, i) => ({ n: l.changed.length, i, last: l.changed.at(-1) ?? l.born })).filter((l) => l.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 6)
  const first = lines.filter((l) => l.born === points[0]!.moment && l.changed.length === 0).length
  return (
    <div className="dnabody">
      <div className="strands" ref={box}>
        <canvas ref={canvas} role="img" aria-label={`The history of ${plural(now.length, 'line')} over ${plural(points.length, 'moment')}. The timeline below moves through it.`} onPointerMove={(e) => { if (e.pointerType === 'mouse') setHover(placeOf(e)) }} onPointerLeave={() => setHover(null)} onClick={(e) => onLook(points[pictures[placeOf(e).column]!.at]!.moment)} />
        {here >= 0 && size.width > 0 && <span className="marker" aria-hidden="true" style={{ left: PAD + here * at.step + (at.step - at.bar) / 2 - 3, width: at.bar + 6 }} />}
        {hover && p && (
          <div className="hover" aria-hidden="true" style={{ left: Math.max(140, Math.min(size.width - 140, hover.x)), top: hover.y + 18 + 120 > size.height ? undefined : hover.y + 18, bottom: hover.y + 18 + 120 > size.height ? size.height - hover.y + 12 : 'auto' }}>
            <b>{moment(project.version(entry).updatedAt)}</b><span>{describe(project, steps.of(entry))}</span>
            {written !== undefined && <><code>{hover.line + 1}  {text[hover.line]?.trim() || ' '}</code><small>Written {moment(project.version(written).updatedAt)}</small></>}
          </div>
        )}
      </div>
      <aside aria-label="Facts">
        <dl>
          <div><dt>{points.length.toLocaleString('en')}</dt><dd>moments that changed it</dd></div>
          <div><dt>{first.toLocaleString('en')} of {now.length.toLocaleString('en')}</dt><dd>lines are still as they were at the start</dd></div>
        </dl>
        <h3>Rewritten most</h3>
        {often.length === 0 ? <p className="text-soft">No line was rewritten yet.</p> : <ol>{often.map((l) => <li key={l.i}><button type="button" className="ev" onClick={() => onLook(l.last)}><b className="code">{now[l.i]!.trim() || ' '}</b><span className="num">{l.n}×</span><small>Line {l.i + 1}, last {moment(project.version(l.last).updatedAt)}</small></button></li>)}</ol>}
      </aside>
    </div>
  )
}
