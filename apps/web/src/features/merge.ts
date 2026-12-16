/** Which branches can be merged, and what the merge screen shows. */
import { type History, mergePieces, type MergePlan } from '@rootline/core'
import { type Block, foldLines, lineStart, nextLine, type Part, row, same } from './compare.ts'

export interface Mergeable { line: number; version: number }

/** The newest version of every other branch with something `ours` does not include, newest first. */
export function mergeable(h: History, ours: number): Mergeable[] {
  const included = new Uint8Array(ours + 1)
  included[ours] = 1
  for (let id = ours; id > 0; id--) if (included[id]) for (const p of h.version(id).parents) included[p] = 1
  const seen = new Set([h.lineOf(ours)])
  const out: Mergeable[] = []
  for (let version = h.size - 1; version >= 0; version--) {
    const line = h.lineOf(version)
    if (seen.has(line)) continue
    seen.add(line)
    if (!included[version]) out.push({ line, version })
  }
  return out
}

/** Folds, gaps and unchanged text are ranges of ours. `index` counts the plan's conflicts. */
export type MergeBlock = Block | { kind: 'conflict'; index: number }

export function mergeBlocks(h: History, plan: MergePlan): MergeBlock[] {
  const ours = h.text(plan.ours)
  const blocks: MergeBlock[] = []
  let parts: Part[] = []
  /** True in the middle of a line, whose rest belongs with what is already shown. */
  let mid = false
  let changes = 0
  const flush = () => {
    if (parts.length > 0) blocks.push(row([parts]))
    parts = []
    mid = false
  }
  const changed = (kind: 'del' | 'add', text: string) => {
    for (let at = 0; at < text.length;) {
      const end = nextLine(text, at, text.length)
      parts.push({ kind, text: text.slice(at, end), change: changes })
      mid = true
      if (text[end - 1] === '\n') flush()
      at = end
    }
  }
  const pieces = mergePieces(h, plan, [])
  pieces.forEach((p, i) => {
    if (p.kind === 'theirs') {
      changed('del', ours.slice(p.aFrom, p.aTo))
      changed('add', p.text!)
      changes++
    } else if (p.kind === 'conflict') {
      flush()
      blocks.push({ kind: 'conflict', index: p.conflict! })
      mid = true
    } else {
      let from = p.aFrom
      const show = (to: number) => {
        if (to > from) parts.push(...same(ours, from, to))
        from = to
      }
      if (mid) {
        show(nextLine(ours, from, p.aTo))
        if (ours[from - 1] !== '\n') return
        flush()
      }
      const isLast = i === pieces.length - 1
      const end = isLast ? p.aTo : Math.max(from, lineStart(ours, p.aTo))
      for (const x of foldLines(ours, from, end, i === 0, isLast)) blocks.push('kind' in x ? x : row([same(ours, x.from, x.to)]))
      from = end
      show(p.aTo)
      mid = parts.length > 0
    }
  })
  flush()
  return blocks
}
