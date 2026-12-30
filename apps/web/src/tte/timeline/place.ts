/**
 * Where everything on the timeline goes. The distance between two points grows with the time
 * between them, but slowly, so that a night does not push the work out of sight.
 */
import type { Project, StepGroup } from '@rootline/core'
import { clock, dayOf } from '../format.ts'

export interface Point { group: StepGroup; x: number; row: number }
export interface Line { id: number; name: string; row: number; /** The entry it left another line at. */ fork: number | null; from: number; to: number }
export interface Placed {
  points: Point[]
  lines: Line[]
  rows: number
  width: number
  xOf(id: number): number
  /** The entries of each line from left to right. */
  steps: ReadonlyMap<number, { ids: number[]; xs: number[] }>
  parentLine: ReadonlyMap<number, number>
}

const LEFT = 72
const RIGHT = 96
const LEAST = 16
const MOST = 110
/** Room for the name after a branch's last point. */
const NAME = 96

const gap = (ms: number) => Math.min(MOST, LEAST + 22 * Math.log2(1 + Math.max(0, ms) / 60_000))
const natural = (groups: readonly StepGroup[]) => groups.reduce((sum, g, i) => sum + (i === 0 ? 0 : gap(g.to - groups[i - 1]!.to)), 0)

/** Without zooming, a short history uses the whole width and a slightly long one is pressed together to fit. */
const base = (groups: readonly StepGroup[], width: number) => Math.min(2.4, Math.max(0.5, fit(groups, width)))
const fit = (groups: readonly StepGroup[], width: number) => Math.max(1, width - LEFT - RIGHT) / Math.max(1, natural(groups))

/** From "all of it fits" to four times the usual size. */
export function zoomLimits(groups: readonly StepGroup[], width: number): [number, number] {
  return [Math.min(1, fit(groups, width) / base(groups, width)), 4]
}

export function place(p: Project, groups: readonly StepGroup[], width: number, zoom: number): Placed {
  const scale = zoom * base(groups, width)
  const xs: number[] = []
  let x = LEFT
  groups.forEach((g, i) => {
    if (i > 0) x += gap(g.to - groups[i - 1]!.to) * scale
    xs.push(x)
  })

  const at = new Float64Array(p.size)
  const steps = new Map<number, { ids: number[]; xs: number[] }>()
  groups.forEach((g, i) => {
    const before = i === 0 ? LEFT - 30 : xs[i - 1]!
    const begin = xs[i]! - Math.min(60 * Math.max(1, zoom), (xs[i]! - before) * 0.8)
    const line = steps.get(g.line) ?? { ids: [], xs: [] }
    steps.set(g.line, line)
    let id: number | null = g.last
    const ids: number[] = []
    for (let n = 0; n < g.steps && id !== null; n++) {
      ids.push(id)
      id = p.parent(id)
    }
    ids.reverse().forEach((step, n) => {
      at[step] = begin + ((xs[i]! - begin) * (n + 1)) / g.steps
      line.ids.push(step)
      line.xs.push(at[step]!)
    })
  })

  const rowEnds: number[] = []
  const lines: Line[] = []
  const rowOf = new Map<number, number>()
  const parentLine = new Map<number, number>()
  for (const id of p.lines()) {
    const s = steps.get(id)
    if (!s) continue
    const fork = p.parent(id)
    const from = fork === null ? s.xs[0]! : at[fork]!
    const to = s.xs.at(-1)!
    let row = id === 0 ? 0 : 1
    while ((rowEnds[row] ?? -1) > from) row++
    rowEnds[row] = id === 0 ? Infinity : to + NAME
    rowOf.set(id, row)
    if (fork !== null) parentLine.set(id, p.lineOf(fork))
    lines.push({ id, name: p.lineName(id), row, fork, from, to })
  }
  return {
    points: groups.map((group, i) => ({ group, x: xs[i]!, row: rowOf.get(group.line)! })),
    lines, rows: Math.max(1, rowEnds.length), width: Math.max(width, x + RIGHT), xOf: (id) => at[id] || x, steps, parentLine,
  }
}

/**
 * The step nearest to a place. A line on another row is better than one on the pointer's row
 * that ended far away. Left of where a branch begins, the line it came from counts.
 */
export function nearest(l: Placed, x: number, row: number): number {
  const off = (k: Line) => distance(k, x) + Math.abs(k.row - row) * ROW_COSTS
  let line = l.lines.reduce((best, k) => (off(k) < off(best) ? k : best))
  while (line.fork !== null) {
    const first = l.steps.get(line.id)!.xs[0]!
    if (x >= (l.xOf(line.fork) + first) / 2) break
    line = l.lines.find((k) => k.id === l.parentLine.get(line.id))!
  }
  const { ids, xs } = l.steps.get(line.id)!
  let [lo, hi] = [0, xs.length - 1]
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (xs[mid]! < x) lo = mid + 1
    else hi = mid
  }
  if (lo > 0 && x - xs[lo - 1]! < xs[lo]! - x) lo--
  return ids[lo]!
}
/** Being one row off counts as much as this many pixels. */
const ROW_COSTS = 60
const distance = (l: Line, x: number) => (x < l.from ? l.from - x : x > l.to ? x - l.to : 0)

const ROOM = 84

/** Times below the points, as many as fit. The day is added when it is another one than before. */
export function ticks(l: Placed, now = Date.now()): { x: number; text: string }[] {
  const out: { x: number; text: string }[] = []
  let day = new Date(now).toDateString()
  for (const { x, group } of l.points) {
    const last = out.at(-1)
    const d = new Date(group.to)
    const other = d.toDateString() !== day
    if (last && x - last.x < (other ? ROOM * 1.3 : ROOM)) continue
    out.push({ x, text: other ? `${dayOf(d, new Date(now))}, ${clock(group.to)}` : clock(group.to) })
    day = d.toDateString()
  }
  return out
}
