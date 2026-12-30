/**
 * A project's history as people remember it. Typing makes a step for every word or two;
 * drawn one by one, they would hide what happened. Steps in one file that follow each other
 * closely become one group. Snapshots, forks and everything that isn't typing stand alone.
 */
import type { EntryKind, Project } from './project.ts'

export interface StepGroup {
  /** The first and the last entry. All between are on the same line, each the parent of the next. */
  first: number
  last: number
  steps: number
  line: number
  kind: EntryKind
  /** The edited file, or the first one that changed. Null if nothing did. */
  file: number | null
  from: number
  to: number
  /** Characters. */
  inserted: number
  deleted: number
}

const PAUSE = 60_000
const LONGEST = 5 * 60_000

/** In the order of their first entries. O(entries). */
export function groupSteps(p: Project, { pause = PAUSE, longest = LONGEST } = {}): StepGroup[] {
  const out: StepGroup[] = []
  const newest = new Map<number, StepGroup>()
  for (let id = 0; id < p.size; id++) {
    const e = p.version(id)
    const line = p.lineOf(id)
    const file = e.changes[0]?.file ?? null
    let inserted = 0
    let deleted = 0
    if (e.kind === 'edit') for (const { file: f, to } of e.changes) if (to) ({ inserted, deleted } = p.history(f).version(to.version).summary)
    const g = newest.get(line)
    if (g && g.kind === 'edit' && e.kind === 'edit' && g.file === file && e.parents[0] === g.last && e.createdAt - g.to <= pause && e.updatedAt - g.from <= longest
      && p.version(g.last).label === undefined && p.children(g.last).length === 1) {
      Object.assign(g, { last: id, steps: g.steps + 1, to: e.updatedAt, inserted: g.inserted + inserted, deleted: g.deleted + deleted })
      continue
    }
    const next: StepGroup = { first: id, last: id, steps: 1, line, kind: e.kind, file, from: e.createdAt, to: e.updatedAt, inserted, deleted }
    newest.set(line, next)
    out.push(next)
  }
  return out
}
