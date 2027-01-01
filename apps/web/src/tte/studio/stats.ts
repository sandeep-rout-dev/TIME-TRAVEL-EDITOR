/** What the recorded steps say about the work on a project. Counted over every branch. */
import type { Project } from '@rootline/core'
import { pathOf } from '../parts/Panes.tsx'

/** A longer break than this is not counted as time spent. */
export const BREAK = 5 * 60_000
const MOST_BARS = 62
const DAY = 86_400_000

export interface Bar { /** Where the day, week or month begins. */ day: number; written: number; deleted: number }
export interface FileStat { file: number; path: string; steps: number; written: number; deleted: number; here: boolean }
export interface Stats {
  spent: number
  /** Characters typed or pasted in the editor. Files that were brought in don't count. */
  written: number
  deleted: number
  /** How many of the written characters are in the project now. */
  kept: number
  steps: number
  unit: 'day' | 'week' | 'month'
  days: Bar[]
  /** The chart leaves out what is older than its first bar. */
  cut: boolean
  /** Steps begun in each hour of the day. */
  hours: number[]
  files: FileStat[]
  branches: number
  merges: number
  restores: number
  snapshots: number
}

const begin = {
  day: (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()),
  week: (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)),
  month: (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1),
}
const next = {
  day: (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1),
  week: (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7),
  month: (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
}

/** Time between steps, without long breaks, in a part of the history. The time before a step belongs to it. */
export function spentIn(p: Project, from = 0, to = Infinity, counts: (entry: number) => boolean = () => true): number {
  let spent = 0
  let last = p.version(0).updatedAt
  for (let id = 1; id < p.size; id++) {
    const e = p.version(id)
    const inside = e.createdAt >= from && e.createdAt <= to && counts(id)
    const gap = e.createdAt - last
    if (inside && gap > 0 && gap <= BREAK) spent += gap
    if (inside) spent += Math.max(0, e.updatedAt - Math.max(e.createdAt, last))
    last = Math.max(last, e.updatedAt)
  }
  return spent
}

export function statsOf(p: Project): Stats {
  const s: Stats = { spent: spentIn(p), written: 0, deleted: 0, kept: 0, steps: p.size - 1, unit: 'day', days: [], cut: false, hours: Array<number>(24).fill(0), files: [], branches: p.lines().length, merges: 0, restores: 0, snapshots: p.bookmarks().length }
  const files = new Map<number, { steps: number; written: number; deleted: number }>()
  const work: { at: number; written: number; deleted: number }[] = []
  for (let id = 1; id < p.size; id++) {
    const e = p.version(id)
    s.hours[new Date(e.createdAt).getHours()]!++
    if (e.kind === 'merge') s.merges++
    if (e.kind === 'restore') s.restores++
    if (e.kind !== 'edit') continue
    const { file, to } = e.changes[0]!
    if (!to) continue
    const { inserted, deleted } = p.history(file).version(to.version).summary
    s.written += inserted
    s.deleted += deleted
    work.push({ at: e.createdAt, written: inserted, deleted })
    const f = files.get(file) ?? { steps: 0, written: 0, deleted: 0 }
    files.set(file, { steps: f.steps + 1, written: f.written + inserted, deleted: f.deleted + deleted })
  }

  for (const { file, version } of p.files()) {
    const h = p.history(file)
    const runs = h.version(version).rope.origins()
    for (let i = 0; i < runs.length; i += 2) {
      // The first version of a file was brought in, and a merge writes nothing new by itself.
      const from = h.version(runs[i]!)
      if (from.parents.length === 1) s.kept += runs[i + 1]!
    }
  }
  s.kept = Math.min(s.kept, s.written)

  s.files = [...files].map(([file, f]) => ({ file, path: pathOf(p, file), here: p.head.tree.get(file) !== undefined, ...f }))
    .sort((a, b) => b.steps - a.steps || b.written - a.written || a.file - b.file)

  if (work.length > 0) {
    const first = work.reduce((n, w) => Math.min(n, w.at), Infinity)
    const end = work.reduce((n, w) => Math.max(n, w.at), 0)
    s.unit = end - first < MOST_BARS * DAY - DAY ? 'day' : end - first < (MOST_BARS - 1) * 7 * DAY ? 'week' : 'month'
    const bars = new Map<number, Bar>()
    for (let d = begin[s.unit](new Date(first)); d.getTime() <= end; d = next[s.unit](d)) bars.set(d.getTime(), { day: d.getTime(), written: 0, deleted: 0 })
    for (const w of work) {
      const bar = bars.get(begin[s.unit](new Date(w.at)).getTime())!
      bar.written += w.written
      bar.deleted += w.deleted
    }
    s.cut = bars.size > MOST_BARS
    s.days = [...bars.values()].slice(-MOST_BARS)
  }
  return s
}
