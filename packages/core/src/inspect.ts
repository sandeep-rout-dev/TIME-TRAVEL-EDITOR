/** Looking inside a history: how many nodes it has, and the same history in smaller pieces. */
import { diff } from './diff.ts'
import { History, type Version } from './history.ts'
import { type Node, Rope } from './rope.ts'

/**
 * Counts every node of every version, a few versions at a time, so it can run between frames.
 * A version's walk stops at nodes already counted: O(nodes) for the whole history.
 */
export class Census {
  /** Versions counted so far. */
  versions = 0
  /** Nodes stored, each counted once. */
  nodes = 0
  /** Nodes there would be if every version had its own. */
  references = 0
  /** Characters in the stored leaves. */
  characters = 0
  /** Characters in a full copy of every version. */
  copies = 0
  private readonly h: History
  /** Nodes in the tree under each node counted so far. */
  private readonly sizes = new Map<Node, number>()

  constructor(h: History) {
    this.h = h
  }

  /** Counts until `performance.now()` passes `until`, at least one version. True once done. */
  advance(until = Infinity): boolean {
    while (this.versions < this.h.size) {
      const { rope } = this.h.version(this.versions++)
      this.references += rope.root ? this.walk(rope.root) : 0
      this.copies += rope.length
      if (performance.now() > until) break
    }
    return this.versions === this.h.size
  }

  private walk(n: Node): number {
    let size = this.sizes.get(n)
    if (size !== undefined) return size
    this.nodes++
    if (n.kind === 'leaf') this.characters += n.text.length
    size = n.kind === 'leaf' ? 1 : 1 + this.walk(n.left) + this.walk(n.right)
    this.sizes.set(n, size)
    return size
  }
}

/**
 * The same versions, with the same ids, parents and names, rebuilt by the same operations in
 * pieces of at most `maxLeaf` characters. A short text is a single piece in a real history;
 * this makes a tree large enough to look at. Who wrote what is not kept.
 */
export function magnify(h: History, maxLeaf: number): History {
  const versions: Omit<Version, 'depth' | 'sealed'>[] = []
  for (let id = 0; id < h.size; id++) {
    const v = h.version(id)
    const parent = v.parents[0]
    let rope = parent === undefined ? Rope.from(h.text(id), { maxLeaf, stamp: id }) : versions[parent]!.rope
    if (parent !== undefined) {
      for (const c of diff(h, parent, id).toReversed()) rope = rope.replace(c.aFrom, c.aTo, v.rope.slice(c.bFrom, c.bTo), id)
    }
    versions.push({ ...v, rope })
  }
  const m = History.restore(versions, h.head.id, { maxLeaf })
  for (const [line, name] of h.lineNames) m.nameLine(line, name)
  return m
}
