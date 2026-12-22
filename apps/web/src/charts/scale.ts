/** Scales, numbers and the shaping of benchmark results, as plain functions. */
import { METHOD_ORDER, type Measure, type MethodName, type Summary } from '../../../../packages/core/bench/compare/summary.ts'

export interface LogScale { (v: number): number; ticks: number[]; domain: [number, number] }

/** Each tick ten times the last. The domain widens to whole powers of ten. */
export function logScale([lo, hi]: [number, number], [from, to]: [number, number]): LogScale {
  if (!(lo > 0) || !(hi > 0)) throw new RangeError('a scale of powers of ten cannot show zero or less')
  let a = Math.floor(Math.log10(Math.min(lo, hi)))
  let b = Math.ceil(Math.log10(Math.max(lo, hi)))
  if (a === b) a--
  const s = ((v: number) => from + ((Math.log10(v) - a) / (b - a)) * (to - from)) as LogScale
  s.ticks = Array.from({ length: b - a + 1 }, (_, i) => 10 ** (a + i))
  s.domain = [10 ** a, 10 ** b]
  return s
}

/**
 * Positions for labels that want to sit at `ys`, at least `gap` apart, in the same order, and
 * inside `[top, bottom]`. Each moves as little as it can.
 */
export function spread(ys: readonly number[], gap: number, [top, bottom]: [number, number]): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]!)
  // Labels that would touch form a group, centred where its members want to be on average.
  type Group = { start: number; members: number[] }
  const groups: Group[] = []
  const centre = (g: Group) => g.members.reduce((t, i) => t + ys[i]!, 0) / g.members.length - ((g.members.length - 1) * gap) / 2
  for (const i of order) {
    let g: Group = { start: ys[i]!, members: [i] }
    while (groups.length > 0) {
      const last = groups.at(-1)!
      if (last.start + last.members.length * gap <= g.start) break
      groups.pop()
      g = { start: 0, members: [...last.members, ...g.members] }
      g.start = centre(g)
    }
    groups.push(g)
  }
  const out = new Array<number>(ys.length)
  const placed = groups.flatMap((g) => g.members.map((i, k) => [i, g.start + k * gap] as const))
  // Then inside the chart: pushed down from the top, and up from the bottom.
  const shiftDown = Math.max(0, top + gap / 2 - placed[0]![1])
  const shiftUp = Math.max(0, placed.at(-1)![1] + shiftDown - (bottom - gap / 2))
  let floor = -Infinity
  for (const [i, y] of placed) {
    out[i] = Math.max(y + shiftDown - shiftUp, floor)
    floor = out[i]! + gap
  }
  return out
}

export interface Point { versions: number; value: number; low: number; high: number; calculated: boolean }
export interface Series { method: MethodName; points: Point[] }

/** One line per method: the median of each cell's runs and their range, or for memory a worked-out value. */
export function seriesOf({ cells }: Summary, { trace, size, measure }: { trace: string; size: number; measure: Measure }): Series[] {
  return METHOD_ORDER.map((method) => ({
    method,
    points: cells
      .filter((c) => c.trace === trace && c.size === size && c.method === method)
      .sort((a, b) => a.versions - b.versions)
      .flatMap((c): Point[] => {
        if (c.values) {
          const [value, low, high] = c.values[measure]
          return [{ versions: c.versions, value, low, high, calculated: false }]
        }
        return measure === 'memory' && c.calculated ? [{ versions: c.versions, value: c.calculated, low: c.calculated, high: c.calculated, calculated: true }] : []
      }),
  }))
}
