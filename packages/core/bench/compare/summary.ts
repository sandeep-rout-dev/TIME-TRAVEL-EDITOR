/** What the docs and the site show of the results. Plain functions, safe to use in a browser. */
import type { Cell, Results, Run } from './run.ts'

export type MethodName = Cell['method']
export const METHOD_ORDER: MethodName[] = ['ours', 'copies', 'changes', 'changes100']
export const METHOD_NAMES: Record<MethodName, string> = { ours: 'Rootline', copies: 'Full copies', changes: 'List of changes', changes100: 'Changes + copy every 100' }

const trim = (n: number) => String(+n.toPrecision(n < 10 ? 2 : 3))

export function formatBytes(b: number): string {
  if (b < 1000) return `${Math.round(b)} bytes`
  const [unit, size] = b < 1e6 ? ['KB', 1e3] : b < 1e9 ? ['MB', 1e6] : ['GB', 1e9]
  return `${trim(b / size)} ${unit}`
}

export function formatMs(ms: number): string {
  if (ms < 0.01) return `${trim(ms * 1000)} µs`
  if (ms < 1) return `${+ms.toPrecision(2)} ms`
  if (ms < 1000) return `${trim(ms)} ms`
  return `${trim(ms / 1000)} s`
}

/** What is measured. Every one is published, whoever wins it. */
export const MEASURES = {
  memory: { title: 'Memory for all versions', of: (r: Run) => r.bytes, format: formatBytes },
  open: { title: 'Time to open a random version', of: (r: Run) => r.openMs, format: formatMs },
  newest: { title: 'Time to open the newest version', of: (r: Run) => r.openNewestMs, format: formatMs },
  edit: { title: 'Time per edit', of: (r: Run) => r.editUs / 1000, format: formatMs },
  compare: { title: 'Time to compare two random versions', of: (r: Run) => r.compareMs, format: formatMs },
  search: { title: 'Time to search every version', of: (r: Run) => r.searchMs, format: formatMs },
  file: { title: 'The history as a file', of: (r: Run) => r.file.plain, format: formatBytes },
  marked: { title: 'Letters a comparison marks as changed', of: (r: Run) => r.marked, format: (n: number) => Math.round(n).toLocaleString('en') },
  packed: { title: 'The history compressed with gzip, which remembers 32 KB', of: (r: Run) => r.file.packed, format: formatBytes },
  long: { title: 'The history compressed with brotli, which remembers 16 MB here', of: (r: Run) => r.file.long, format: formatBytes },
} as const
export type Measure = keyof typeof MEASURES

/** Median, lowest and highest of the runs. */
export type Spread = [median: number, low: number, high: number]
export interface SummaryCell { trace: string; size: number; versions: number; method: MethodName; runs: number; values?: Record<Measure, Spread>; calculated?: number; over?: string }
export interface Summary { machine: Record<string, string>; cells: SummaryCell[] }

const short = (x: number) => +x.toPrecision(4)

export function summarise({ machine, cells }: Results): Summary {
  return {
    machine,
    cells: cells.map((c) => ({
      trace: c.trace, size: c.size, versions: c.versions, method: c.method, runs: c.runs.length,
      // A cell that ran out of time in any run has no fair median.
      ...(c.runs.length > 0 && !c.over && { values: Object.fromEntries(Object.entries(MEASURES).map(([k, m]) => [k, spreadOf(c.runs.map(m.of))])) as Record<Measure, Spread> }),
      ...(c.calculated && { calculated: short(c.calculated.bytes) }),
      ...(c.over && { over: c.over }),
    })),
  }
}

function spreadOf(xs: number[]): Spread {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return [s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2, s[0]!, s.at(-1)!].map(short) as Spread
}

/** One result as people read it: the median, and the range when it shows. */
export function say(c: SummaryCell | undefined, measure: Measure): string {
  if (!c) return '–'
  const { format } = MEASURES[measure]
  if (c.over) return c.over
  if (c.values) {
    const [mid, low, high] = c.values[measure].map(format)
    return low === high ? mid! : `${mid} (${low} to ${high})`
  }
  return measure === 'memory' && c.calculated ? `${format(c.calculated)} (calculated)` : '–'
}
