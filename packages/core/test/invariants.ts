import type { Leaf, Node, Rope } from '../src/index.ts'

export function leaves(node: Node | null, out: Leaf[] = []): Leaf[] {
  if (!node) return out
  if (node.kind === 'leaf') out.push(node)
  else {
    leaves(node.left, out)
    leaves(node.right, out)
  }
  return out
}

export function nodeSet(node: Node | null, out = new Set<Node>()): Set<Node> {
  if (!node) return out
  out.add(node)
  if (node.kind === 'branch') {
    nodeSet(node.left, out)
    nodeSet(node.right, out)
  }
  return out
}

/** Throws if any structural promise of the rope is broken. */
export function checkInvariants(rope: Rope): void {
  const fail = (why: string): never => {
    throw new Error(`invariant broken: ${why}`)
  }
  const visit = (n: Node): void => {
    if (n.kind === 'leaf') {
      if (n.text.length === 0) fail('empty leaf')
      if (n.text.length > rope.maxLeaf) fail('oversized leaf')
      if (n.length !== n.text.length) fail('leaf length')
      if (n.newlines !== n.text.split('\n').length - 1) fail('leaf newlines')
      if (n.height !== 0) fail('leaf height')
      let total = 0
      for (let i = 0; i < n.runs.length; i += 2) {
        if (n.runs[i + 1]! <= 0) fail('empty run')
        if (i > 0 && n.runs[i] === n.runs[i - 2]) fail('uncoalesced runs')
        total += n.runs[i + 1]!
      }
      if (total !== n.length) fail('runs do not cover leaf')
      return
    }
    visit(n.left)
    visit(n.right)
    if (Math.abs(n.left.height - n.right.height) > 1) fail('AVL balance')
    if (n.height !== 1 + Math.max(n.left.height, n.right.height)) fail('height')
    if (n.length !== n.left.length + n.right.length) fail('length')
    if (n.newlines !== n.left.newlines + n.right.newlines) fail('newlines')
  }
  if (rope.root) visit(rope.root)
  const ls = leaves(rope.root)
  for (let i = 1; i < ls.length; i++) {
    if (ls[i - 1]!.length + ls[i]!.length <= rope.maxLeaf) fail('neighbours should have been merged')
  }
}
