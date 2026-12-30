/** A step of the project's history in words. */
import type { Project, StepGroup } from '@rootline/core'

const nameOf = (path: string) => path.split('/').at(-1)!

export function describe(p: Project, g: StepGroup): string {
  const e = p.version(g.last)
  const before = e.parents[0] === undefined ? null : p.version(e.parents[0]).tree
  const [first] = e.changes
  const many = e.changes.length
  const now = first?.to?.path
  const was = first && before?.get(first.file)?.path
  switch (g.kind) {
    case 'start': return many === 0 ? 'Started empty' : many === 1 ? `Started with ${nameOf(now!)}` : `Started with ${many} files`
    case 'edit': return `Edited ${nameOf(now ?? was ?? 'a file')}`
    case 'create': return many === 1 ? `Created ${nameOf(now!)}` : `Added ${many} files`
    case 'rename': return `Renamed ${nameOf(was!)} to ${now!.split('/').slice(0, -1).join('/') === was!.split('/').slice(0, -1).join('/') ? nameOf(now!) : now!}`
    case 'move': return many === 1 ? `Moved ${nameOf(now!)}` : `Moved ${many} files`
    case 'delete': return many === 1 ? `Deleted ${nameOf(was!)}` : `Deleted ${many} files`
    case 'restore': return many === 1 ? `Restored ${nameOf(now ?? was!)}` : 'Restored an earlier state'
    case 'merge': return `Merged ${p.lineName(p.lineOf(e.parents[1] ?? g.last))}`
  }
}

/** The group an entry is in, and the entry before the group: what its changes are measured against. */
export function stepWithin(p: Project, groups: readonly StepGroup[], id: number): { group: StepGroup; since: number | null } {
  const line = p.lineOf(id)
  const group = groups.findLast((g) => g.line === line && g.first <= id)!
  return { group, since: p.parent(group.first) }
}
