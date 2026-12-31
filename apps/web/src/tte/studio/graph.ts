/** The branches as rows from new to old, each with the lanes that pass through it. */
import type { Project, StepGroup } from '@rootline/core'
import type { Steps } from '../timeline/steps.ts'

export interface GraphRow {
  group: StepGroup
  lane: number
  /** Whether the point's own line goes on above and below it. */
  up: boolean
  down: boolean
  /** Other lanes that pass by. */
  through: number[]
  /** Lanes that come from above and began at this point. */
  forks: number[]
  /** The lane of the branch that was merged here. */
  merged: number | null
}

export function graphOf(p: Project, steps: Steps): { rows: GraphRow[]; lanes: number } {
  const groups = [...steps.groups].sort((a, b) => b.last - a.last)
  const rowOf = new Map(groups.map((g, i) => [g, i]))
  const at = (entry: number) => rowOf.get(steps.of(entry))!

  // Every line covers the rows from its newest point, or the merge that took it in, down to where it left.
  const spans = new Map<number, { top: number; end: number }>()
  groups.forEach((g, i) => {
    const s = spans.get(g.line)
    if (s) s.end = i
    else spans.set(g.line, { top: i, end: i })
  })
  const merges = new Map<number, number>()
  groups.forEach((g, i) => {
    const source = p.version(g.last).parents[1]
    if (source === undefined) return
    const line = p.lineOf(source)
    merges.set(i, line)
    const s = spans.get(line)!
    s.top = Math.min(s.top, i)
  })
  for (const [line, s] of spans) {
    const fork = p.parent(line)
    if (fork !== null) s.end = at(fork)
  }

  const laneOf = new Map<number, number>()
  const free: number[] = [] // for each lane, the first row that is not taken
  for (const [line, s] of [...spans].sort(([a, x], [b, y]) => Number(b === 0) - Number(a === 0) || x.top - y.top || a - b)) {
    let lane = line === 0 ? 0 : 1
    while (line !== 0 && (free[lane] ?? 0) > s.top) lane++
    free[lane] = line === 0 ? Infinity : s.end + 1
    laneOf.set(line, lane)
  }

  const rows = groups.map((group, i): GraphRow => {
    const own = spans.get(group.line)!
    return { group, lane: laneOf.get(group.line)!, up: i > own.top, down: i < own.end, through: [], forks: [], merged: merges.has(i) ? laneOf.get(merges.get(i)!)! : null }
  })
  for (const [line, s] of spans) {
    const lane = laneOf.get(line)!
    for (let i = s.top; i <= s.end; i++) {
      const row = rows[i]!
      if (row.group.line === line) continue
      if (i === s.end && p.parent(line) !== null) row.forks.push(lane)
      else if (i > s.top) row.through.push(lane)
    }
  }
  return { rows, lanes: Math.max(1, ...[...laneOf.values()].map((l) => l + 1)) }
}
