/**
 * Structural diff: compares versions by walking only the rope nodes that differ.
 *
 * Birth-stamp rule: if A is an ancestor of B, a node reachable from B whose birth stamp is
 * no later than A must be a node of A (B's rope was built from A's by path copying). So:
 *   1. Walk B; stop at every node born no later than A. Those subtrees are shared.
 *   2. Walk A; stop at the shared nodes found in step 1.
 * Between consecutive shared subtrees lie the changed regions. Only nodes on edited paths
 * are visited: O(k log n) for k scattered edits, instead of O(n).
 *
 * Two versions on different branches are compared through their lowest common ancestor L:
 * L→A and L→B are both ancestor diffs, and their changes are lined up in L's coordinates.
 */
import type { History } from './history.ts'
import { myers, type Hunk } from './myers.ts'
import type { Node, Rope } from './rope.ts'

/** Text a[aFrom, aTo) in the first version becomes b[bFrom, bTo) in the second. */
export type Change = Hunk

export interface DiffOptions {
  /** Report changes as whole words (default) or single characters. */
  granularity?: 'word' | 'char'
  /** Above this many token edits a region is reported as one change. Default 5000. */
  maxD?: number
  /** If given, receives the number of rope nodes visited (to prove sharing is skipped). */
  stats?: { visited: number }
}

type Token = { node: Node } | { text: string }

/** Unrefined changes from ancestor `anc` (id `ancId`) to its descendant `desc`, in leaf-sized pieces. */
export function rawAncestorChanges(anc: Rope, desc: Rope, ancId: number, stats?: { visited: number }): Change[] {
  const shared = new Set<Node>()
  const walk = (n: Node | null, isShared: (n: Node) => boolean, out: Token[]): Token[] => {
    if (!n) return out
    if (stats) stats.visited++
    if (isShared(n)) {
      shared.add(n)
      out.push({ node: n })
    } else if (n.kind === 'leaf') out.push({ text: n.text })
    else {
      walk(n.left, isShared, out)
      walk(n.right, isShared, out)
    }
    return out
  }
  const b = walk(desc.root, (n) => n.birth <= ancId, [])
  const a = walk(anc.root, (n) => shared.has(n), [])

  const changes: Change[] = []
  let i = 0
  let j = 0
  let aOff = 0
  let bOff = 0
  while (i < a.length || j < b.length) {
    const aFrom = aOff
    const bFrom = bOff
    while (i < a.length && 'text' in a[i]!) aOff += (a[i++] as { text: string }).text.length
    while (j < b.length && 'text' in b[j]!) bOff += (b[j++] as { text: string }).text.length
    if (aOff > aFrom || bOff > bFrom) changes.push({ aFrom, aTo: aOff, bFrom, bTo: bOff })
    if (i < a.length || j < b.length) {
      const node = (a[i] as { node: Node } | undefined)?.node
      // Holds for a true ancestor. Stopping here also keeps a misuse from looping forever.
      if (!node || node !== (b[j] as { node: Node } | undefined)?.node) throw new RangeError(`version ${ancId} is not an ancestor of the other version`)
      const len = node.length // the same node heads both lists
      aOff += len
      bOff += len
      i++
      j++
    }
  }
  return changes
}

// Marks (\p{M}) and zero-width joiners belong to the word: Hindi vowel signs, for example.
const WORD = /[\p{L}\p{M}\p{N}_\u200c\u200d]+|\s+|[^\p{L}\p{M}\p{N}_\s\u200c\u200d]/gu

function tokenize(text: string, granularity: 'word' | 'char'): string[] {
  return granularity === 'char' ? text.split('') : (text.match(WORD) ?? [])
}

/** Narrows each change to the words (or characters) that really differ, using Myers. */
export function refine(a: Rope, b: Rope, raw: readonly Change[], opts: DiffOptions = {}): Change[] {
  const granularity = opts.granularity ?? 'word'
  const out: Change[] = []
  for (const c of raw) {
    const at = tokenize(a.slice(c.aFrom, c.aTo), granularity)
    const bt = tokenize(b.slice(c.bFrom, c.bTo), granularity)
    const hunks = myers(at, bt, opts.maxD ?? 5000)
    if (!hunks) {
      out.push(c)
      continue
    }
    const offsets = (tokens: string[], base: number) => {
      const o = [base]
      for (const t of tokens) o.push(o.at(-1)! + t.length)
      return o
    }
    const ao = offsets(at, c.aFrom)
    const bo = offsets(bt, c.bFrom)
    for (const h of hunks) out.push({ aFrom: ao[h.aFrom]!, aTo: ao[h.aTo]!, bFrom: bo[h.bFrom]!, bTo: bo[h.bTo]! })
  }
  return out
}

/** Exact changes from ancestor version `anc` to descendant `desc`. */
export function ancestorChanges(h: History, anc: number, desc: number, opts: DiffOptions = {}): Change[] {
  const a = h.version(anc).rope
  const b = h.version(desc).rope
  return refine(a, b, rawAncestorChanges(a, b, anc, opts.stats), opts)
}

/** A stretch of the common ancestor that either side changed, located in all three versions. */
export interface Region {
  lFrom: number
  lTo: number
  aFrom: number
  aTo: number
  bFrom: number
  bTo: number
  inA: boolean
  inB: boolean
}

/**
 * Lines up base→A and base→B changes in the base's (L's) coordinates. The base is usually a
 * first-parent ancestor of both. When a side includes it only through a merge, birth stamps
 * do not apply between them, so that side goes through the general `diff` instead. Changes that overlap or touch form one
 * region; between regions the three texts are identical.
 */
export function regions(h: History, base: number, a: number, b: number, opts: DiffOptions = {}): Region[] {
  const changesTo = (v: number) =>
    base === v ? [] : h.isAncestor(base, v) ? ancestorChanges(h, base, v, opts) : diff(h, base, v, opts)
  const ca = changesTo(a)
  const cb = changesTo(b)
  const all = [...ca.map((c) => ({ c, side: 0 })), ...cb.map((c) => ({ c, side: 1 }))]
    .sort((p, q) => p.c.aFrom - q.c.aFrom || p.c.aTo - q.c.aTo)
  const out: Region[] = []
  const shift = [0, 0] // how far A and B have moved relative to L, from earlier regions
  let cur: Region | null = null
  let grow = [0, 0]
  const close = () => {
    if (!cur) return
    cur.aTo = cur.lTo + shift[0]! + grow[0]!
    cur.bTo = cur.lTo + shift[1]! + grow[1]!
    shift[0]! += grow[0]!
    shift[1]! += grow[1]!
    out.push(cur)
  }
  for (const { c, side } of all) {
    if (!cur || c.aFrom > cur.lTo) {
      close()
      cur = { lFrom: c.aFrom, lTo: c.aTo, aFrom: c.aFrom + shift[0]!, aTo: 0, bFrom: c.aFrom + shift[1]!, bTo: 0, inA: false, inB: false }
      grow = [0, 0]
    }
    cur.lTo = Math.max(cur.lTo, c.aTo)
    grow[side]! += c.bTo - c.bFrom - (c.aTo - c.aFrom)
    if (side === 0) cur.inA = true
    else cur.inB = true
  }
  close()
  return out
}

/** Changes that turn version `a` into version `b`: either direction, any branches. */
export function diff(h: History, a: number, b: number, opts: DiffOptions = {}): Change[] {
  if (a === b) return []
  const ra = h.version(a).rope
  const rb = h.version(b).rope
  const out: Change[] = []
  for (const r of regions(h, h.lca(a, b), a, b, opts)) {
    const c = { aFrom: r.aFrom, aTo: r.aTo, bFrom: r.bFrom, bTo: r.bTo }
    // A one-sided region is already refined; a region both sides touched needs another pass.
    out.push(...(r.inA && r.inB ? refine(ra, rb, [c], opts) : [c]))
  }
  return out.filter((c) => c.aTo > c.aFrom || c.bTo > c.bFrom)
}

/** Applies changes from `diff(h, a, b)` to text a, taking inserted text from text b. */
export function applyChanges(a: string, b: string, changes: readonly Change[]): string {
  let out = ''
  let i = 0
  for (const c of changes) {
    out += a.slice(i, c.aFrom) + b.slice(c.bFrom, c.bTo)
    i = c.aTo
  }
  return out + a.slice(i)
}
