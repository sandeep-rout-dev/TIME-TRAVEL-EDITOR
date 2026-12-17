/** Lays out two versions' trees in one picture, drawing every shared node once. */
import type { Node, Rope } from '@rootline/core'

export type Status = 'shared' | 'old' | 'fresh'

export interface ShownNode {
  node: Node
  /** Columns and rows of a grid. Columns can be fractional for nodes above their children. */
  column: number
  row: number
  status: Status
  /** What is hidden below it, itself included; null if nothing is. */
  fold: { nodes: number; fresh: number } | null
}

/** Indices into `nodes`. `fresh`: part of the second tree only. */
export interface ShownLink { from: number; to: number; fresh: boolean }

export interface ShownTree {
  nodes: ShownNode[]
  links: ShownLink[]
  columns: number
  rows: number
  /** Over both whole trees, folded or not. */
  shared: number
  old: number
  fresh: number
}

function collect(root: Node | null): Set<Node> {
  const out = new Set<Node>()
  const walk = (n: Node) => {
    out.add(n)
    if (n.kind === 'branch') {
      walk(n.left)
      walk(n.right)
    }
  }
  if (root) walk(root)
  return out
}

/**
 * At most `limit` nodes are drawn, and the rest is folded. Where the trees differ is opened
 * first, so the new path is the last thing to be hidden. Nodes in `opened` are always open.
 */
export function shownTree(a: Rope, b: Rope, { limit, opened = new Set() }: { limit: number; opened?: ReadonlySet<Node> }): ShownTree {
  const inA = collect(a.root)
  const inB = collect(b.root)
  const status = (n: Node): Status => (!inA.has(n) ? 'fresh' : inB.has(n) ? 'shared' : 'old')

  // Which nodes to open: breadth first, differing nodes before shared ones.
  const drawn = new Set<Node>()
  const open = new Set<Node>()
  const differing: Node[] = []
  const same: Node[] = []
  const draw = (n: Node | null) => {
    if (!n || drawn.has(n)) return
    drawn.add(n)
    if (n.kind === 'branch') (status(n) === 'shared' ? same : differing).push(n)
  }
  draw(b.root)
  draw(a.root)
  for (let d = 0, s = 0; d < differing.length || s < same.length;) {
    const n = (d < differing.length ? differing[d++] : same[s++])!
    if (n.kind !== 'branch' || (drawn.size + 2 > limit && !opened.has(n))) continue
    open.add(n)
    draw(n.left)
    draw(n.right)
  }

  // The first tree takes the left side; what only the second has follows on the right.
  const top = Math.max(a.root?.height ?? 0, b.root?.height ?? 0)
  const nodes: ShownNode[] = []
  const index = new Map<Node, number>()
  let next = 0
  const place = (n: Node): number => {
    const known = index.get(n)
    if (known !== undefined) return nodes[known]!.column
    const start = next
    const below = n.kind === 'branch' && open.has(n) ? [n.left, n.right].filter((c) => !index.has(c)).map(place) : []
    const column = below.length > 0 ? below.reduce((x, y) => x + y, 0) / below.length : start
    if (below.length === 0) next = start + 1
    const hidden = n.kind === 'branch' && !open.has(n) ? collect(n) : null
    index.set(n, nodes.length)
    nodes.push({
      node: n, column, row: top - n.height, status: status(n),
      fold: hidden && { nodes: hidden.size, fresh: [...hidden].filter((x) => !inA.has(x)).length },
    })
    return column
  }
  if (a.root) place(a.root)
  if (b.root) place(b.root)

  const links: ShownLink[] = []
  for (const [i, { node: n, status: s }] of nodes.entries()) {
    if (n.kind !== 'branch' || !open.has(n)) continue
    for (const c of [n.left, n.right]) links.push({ from: i, to: index.get(c)!, fresh: s === 'fresh' })
  }
  const shared = [...inB].filter((n) => inA.has(n)).length
  return { nodes, links, columns: next, rows: nodes.length > 0 ? top + 1 : 0, shared, old: inA.size - shared, fresh: inB.size - shared }
}
