/** What the layers over the code and Code DNA need to know about the lines of a file. */
import type { Project, StoryLine, StoryPoint } from '@rootline/core'
import type { Steps } from '../timeline/steps.ts'

/**
 * The versions of a file on the way to an entry, oldest first: one for each point of the
 * timeline that changed it. A point's half-typed steps are left out.
 */
export function pointsOf(steps: Steps, file: number, tip: number): StoryPoint[] {
  const p = steps.project
  const out: StoryPoint[] = []
  for (let id: number | null = tip; id !== null; id = steps.since(id)) {
    const version = p.version(id).tree.get(file)?.version
    if (version === undefined) continue
    // Going back in time: the same version again means that it came earlier.
    if (out.at(-1)?.version === version) out.pop()
    out.push({ version, moment: id })
  }
  return out.reverse()
}

export const SPANS = [['all', 'All time'], ['month', 'Last 30 days'], ['week', 'Last 7 days'], ['today', 'Today'], ['hour', 'Last hour']] as const
export type Span = (typeof SPANS)[number][0]

/** When a span of time began. Days begin at midnight here. */
export function since(span: Span, now = Date.now()): number {
  if (span === 'all') return 0
  if (span === 'hour') return now - 3_600_000
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - { today: 0, week: 6, month: 29 }[span]).getTime()
}

/** How often each line was rewritten since a time. */
export function heat(p: Project, lines: readonly StoryLine[], from: number): number[] {
  return lines.map((l) => l.changed.reduce((n, entry) => n + Number(p.version(entry).updatedAt >= from), 0))
}

/** Puts versions into steps from old to new, by their order and not by the clock, so that a night doesn't use up the colours. */
export function ages(versions: Iterable<number>, count: number): Map<number, number> {
  const all = [...new Set(versions)].sort((a, b) => a - b)
  return new Map(all.map((v, i) => [v, all.length === 1 ? count - 1 : Math.round((i * (count - 1)) / (all.length - 1))]))
}
