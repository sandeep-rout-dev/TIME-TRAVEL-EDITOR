/** Scales, numbers and the shaping of benchmark results, as plain functions. */
import type { Cell, Results, Run } from '../../../../packages/core/bench/compare/run.ts'

export type MethodName = Cell['method']
export const METHOD_ORDER: MethodName[] = ['ours', 'copies', 'changes', 'changes100']
export const METHOD_NAMES: Record<MethodName, string> = { ours: 'Rootline', copies: 'Full copies', changes: 'List of changes', changes100: 'Changes + copy every 100' }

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

const trim = (n: number) => String(+n.toPrecision(n < 10 ? 2 : 3))

export function formatBytes(b: number): string {
  if (b < 1000) return `${Math.round(b)} bytes`
  const [unit, size] = b < 1e6 ? ['KB', 1e3] : b < 1e9 ? ['MB', 1e6] : ['GB', 1e9]
  return `${trim(b / size)} ${unit}`
}

export function formatMs(ms: number): string {
  if (ms < 0.001) return `${trim(ms * 1000)} µs`
  if (ms < 1) return `${+ms.toPrecision(2)} ms`
  if (ms < 1000) return `${trim(ms)} ms`
  return `${trim(ms / 1000)} s`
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

/** One line per method: the median of each cell's runs, its range, or a worked-out value. */
export function seriesOf(results: Results, { trace, size, value, calculated }: { trace: string; size: number; value: (r: Run) => number; calculated?: (c: Cell) => number | undefined }): Series[] {
  return METHOD_ORDER.map((method) => ({
    method,
    points: results.cells
      .filter((c) => c.trace === trace && c.size === size && c.method === method)
      .sort((a, b) => a.versions - b.versions)
      .flatMap((c): Point[] => {
        const worked = calculated?.(c)
        if (c.runs.length === 0) return worked === undefined ? [] : [{ versions: c.versions, value: worked, low: worked, high: worked, calculated: true }]
        const xs = c.runs.map(value).sort((a, b) => a - b)
        return [{ versions: c.versions, value: xs.length % 2 ? xs[xs.length >> 1]! : (xs[xs.length / 2 - 1]! + xs[xs.length / 2]!) / 2, low: xs[0]!, high: xs.at(-1)!, calculated: false }]
      }),
  }))
}
