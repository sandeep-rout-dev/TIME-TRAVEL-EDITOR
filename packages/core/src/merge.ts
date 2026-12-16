/**
 * Three-way merge of two versions. The base is the newest version both already include,
 * counting earlier merges (`History.mergeBase`).
 *
 * Each changed region (see `regions` in diff.ts) is classified:
 *   only one side changed it  → take that side
 *   both made the same change → take it
 *   both changed it differently → conflict, which the caller resolves
 */
import { regions } from './diff.ts'
import type { History } from './history.ts'

/** Ranges in ours (a…) and theirs (b…), with the three texts. */
export interface Conflict {
  aFrom: number
  aTo: number
  bFrom: number
  bTo: number
  base: string
  ours: string
  theirs: string
}

export interface MergePlan {
  base: number
  ours: number
  theirs: number
  conflicts: Conflict[]
  /** Regions of theirs to copy into ours, in ours' coordinates. */
  takeTheirs: { aFrom: number; aTo: number; bFrom: number; bTo: number }[]
}

/** How to settle one conflict: keep ours, take theirs, keep both (ours first), or new text. */
export type Resolution = 'ours' | 'theirs' | 'both' | { text: string }

export function planMerge(h: History, ours: number, theirs: number): MergePlan {
  const base = h.mergeBase(ours, theirs)
  const a = h.version(ours).rope
  const b = h.version(theirs).rope
  const l = h.version(base).rope
  const plan: MergePlan = { base, ours, theirs, conflicts: [], takeTheirs: [] }
  for (const r of regions(h, base, ours, theirs)) {
    const range = { aFrom: r.aFrom, aTo: r.aTo, bFrom: r.bFrom, bTo: r.bTo }
    if (!r.inA) plan.takeTheirs.push(range)
    else if (r.inB) {
      const oursText = a.slice(r.aFrom, r.aTo)
      const theirsText = b.slice(r.bFrom, r.bTo)
      if (oursText !== theirsText) plan.conflicts.push({ ...range, base: l.slice(r.lFrom, r.lTo), ours: oursText, theirs: theirsText })
    }
  }
  return plan
}
