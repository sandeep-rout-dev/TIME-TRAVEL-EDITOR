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
import { lineChanges } from './lines.ts'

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

/** `base` is given when a project knows better: a file may have been taken back to an older version on purpose.
 * `lines`: judge whole lines, as code needs, instead of words. */
export function planMerge(h: History, ours: number, theirs: number, base = h.mergeBase(ours, theirs), { lines = false } = {}): MergePlan {
  const a = h.version(ours).rope
  const b = h.version(theirs).rope
  const l = h.version(base).rope
  const plan: MergePlan = { base, ours, theirs, conflicts: [], takeTheirs: [] }
  for (const r of regions(h, base, ours, theirs, {}, lines ? (from, to) => lineChanges(h, from, to) : undefined)) {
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

interface Step {
  aFrom: number
  aTo: number
  bFrom: number
  bTo: number
  /** Index into `plan.conflicts`, if this is one. */
  conflict?: number
}

/** Everything a merge changes in ours, from left to right. */
export function mergeSteps(plan: MergePlan): Step[] {
  const pick = ({ aFrom, aTo, bFrom, bTo }: Step) => ({ aFrom, aTo, bFrom, bTo })
  return [...plan.takeTheirs.map(pick), ...plan.conflicts.map((c, conflict) => ({ ...pick(c), conflict }))].sort((x, y) => x.aFrom - y.aFrom)
}

/** A stretch of the merged text, and the range of ours it stands for. */
export interface MergePiece {
  aFrom: number
  aTo: number
  /** Index into `plan.conflicts`, if this is one. */
  conflict?: number
  /** Already in ours, brought in by theirs (an empty text is a removal), or a conflict. */
  kind: 'same' | 'theirs' | 'conflict'
  /** Null while its conflict is open. */
  text: string | null
}

/**
 * The text a merge would produce, piece by piece, without changing the history. Conflicts
 * whose resolution is null are left open.
 */
export function mergePieces(h: History, plan: MergePlan, resolutions: readonly (Resolution | null)[]): MergePiece[] {
  const a = h.version(plan.ours).rope
  const b = h.version(plan.theirs).rope
  const out: MergePiece[] = []
  let at = 0
  const same = (to: number) => {
    if (to > at) out.push({ kind: 'same', aFrom: at, aTo: to, text: a.slice(at, to) })
  }
  for (const { aFrom, aTo, bFrom, bTo, conflict } of mergeSteps(plan)) {
    same(aFrom)
    if (conflict === undefined) out.push({ kind: 'theirs', aFrom, aTo, text: b.slice(bFrom, bTo) })
    else {
      const { ours, theirs } = plan.conflicts[conflict]!
      const r = resolutions[conflict] ?? null
      out.push({ aFrom, aTo, conflict, kind: 'conflict', text: r === null ? null : r === 'ours' ? ours : r === 'theirs' ? theirs : r === 'both' ? ours + theirs : r.text })
    }
    at = aTo
  }
  same(a.length)
  return out
}
