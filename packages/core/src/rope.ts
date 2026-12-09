/**
 * Persistent rope: an immutable, height-balanced (AVL) binary tree whose leaves hold text.
 *
 * Every edit copies only the nodes on the path it touches and returns a new root, so old
 * versions stay valid and share all their other nodes with new ones.
 *
 * All offsets are UTF-16 code units, matching JavaScript strings and CodeMirror.
 * Lines end at "\n".
 */

export interface Leaf {
  readonly kind: 'leaf'
  readonly height: 0
  readonly length: number
  readonly newlines: number
  /** Version that created this node. */
  readonly birth: number
  readonly text: string
  /** Who wrote what, run-length encoded: [version, count, version, count, ...]. */
  readonly runs: readonly number[]
}

export interface Branch {
  readonly kind: 'branch'
  readonly height: number
  readonly length: number
  readonly newlines: number
  readonly birth: number
  readonly left: Node
  readonly right: Node
}

export type Node = Leaf | Branch

/** Zero-based line and column. */
export interface Position {
  line: number
  column: number
}

export interface RopeOptions {
  /** Maximum characters per leaf. */
  maxLeaf?: number
  /** Version number recorded on new nodes and characters. */
  stamp?: number
}

export const DEFAULT_MAX_LEAF = 256

// ---------------------------------------------------------------- node constructors

function countNewlines(text: string): number {
  let count = 0
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count++
  return count
}

function makeLeaf(text: string, runs: readonly number[], birth: number): Leaf {
  return { kind: 'leaf', height: 0, length: text.length, newlines: countNewlines(text), birth, text, runs }
}

function makeBranch(left: Node, right: Node, birth: number): Branch {
  return {
    kind: 'branch',
    height: 1 + Math.max(left.height, right.height),
    length: left.length + right.length,
    newlines: left.newlines + right.newlines,
    birth,
    left,
    right,
  }
}

/**
 * Node constructors for loaders (persistence). They do not check balance or leaf size;
 * callers must validate first. Not for general use.
 */
export const leafNode = makeLeaf
export const branchNode = makeBranch

// ---------------------------------------------------------------- origin runs

function concatRuns(a: readonly number[], b: readonly number[]): readonly number[] {
  if (a.length === 0) return b
  if (b.length === 0) return a
  if (a[a.length - 2] !== b[0]) return [...a, ...b]
  return [...a.slice(0, -1), a[a.length - 1]! + b[1]!, ...b.slice(2)]
}

function sliceRuns(runs: readonly number[], from: number, to: number): number[] {
  const out: number[] = []
  let start = 0
  for (let i = 0; i < runs.length; i += 2) {
    const end = start + runs[i + 1]!
    const count = Math.min(end, to) - Math.max(start, from)
    if (count > 0) out.push(runs[i]!, count)
    start = end
  }
  return out
}

function sliceLeaf(leaf: Leaf, from: number, to: number, birth: number): Leaf {
  return makeLeaf(leaf.text.slice(from, to), sliceRuns(leaf.runs, from, to), birth)
}

function mergeLeaves(a: Leaf, b: Leaf, birth: number): Leaf {
  return makeLeaf(a.text + b.text, concatRuns(a.runs, b.runs), birth)
}

// ---------------------------------------------------------------- balance: join

/** Combines two nodes whose heights differ by at most 2, rotating if they differ by 2. */
function balance(l: Node, r: Node, birth: number): Node {
  if (l.kind === 'branch' && l.height > r.height + 1) {
    if (l.left.height >= l.right.height) {
      return makeBranch(l.left, makeBranch(l.right, r, birth), birth)
    }
    const mid = l.right as Branch // taller than l.left, so it cannot be a leaf
    return makeBranch(makeBranch(l.left, mid.left, birth), makeBranch(mid.right, r, birth), birth)
  }
  if (r.kind === 'branch' && r.height > l.height + 1) {
    if (r.right.height >= r.left.height) {
      return makeBranch(makeBranch(l, r.left, birth), r.right, birth)
    }
    const mid = r.left as Branch
    return makeBranch(makeBranch(l, mid.left, birth), makeBranch(mid.right, r.right, birth), birth)
  }
  return makeBranch(l, r, birth)
}

/** Concatenates two balanced trees of any heights. O(|height difference|). */
function join(l: Node | null, r: Node | null, birth: number): Node | null {
  if (!l) return r
  if (!r) return l
  return joinNodes(l, r, birth)
}

function joinNodes(l: Node, r: Node, birth: number): Node {
  if (l.kind === 'branch' && l.height > r.height + 1) {
    return balance(l.left, joinNodes(l.right, r, birth), birth)
  }
  if (r.kind === 'branch' && r.height > l.height + 1) {
    return balance(joinNodes(l, r.left, birth), r.right, birth)
  }
  return makeBranch(l, r, birth)
}

// ---------------------------------------------------------------- leaves at the edges

function firstLeaf(n: Node): Leaf {
  while (n.kind === 'branch') n = n.left
  return n
}

function lastLeaf(n: Node): Leaf {
  while (n.kind === 'branch') n = n.right
  return n
}

function popFirst(n: Node, birth: number): [Leaf, Node | null] {
  if (n.kind === 'leaf') return [n, null]
  const [leaf, rest] = popFirst(n.left, birth)
  return [leaf, join(rest, n.right, birth)]
}

function popLast(n: Node, birth: number): [Node | null, Leaf] {
  if (n.kind === 'leaf') return [null, n]
  const [rest, leaf] = popLast(n.right, birth)
  return [join(n.left, rest, birth), leaf]
}

/**
 * Concatenates, merging the two leaves at the seam if they fit in one. O(log n).
 *
 * Invariant (P): two neighbouring leaves never fit together in one leaf, so a rope has at
 * most about 2n / maxLeaf leaves and cannot fragment. If both inputs satisfy P, one merge is
 * enough: the merged leaf is larger than either piece, and neither piece fitted with its
 * other neighbour before.
 */
function concatNodes(l: Node | null, r: Node | null, max: number, birth: number): Node | null {
  if (!l || !r) return l ?? r
  if (lastLeaf(l).length + firstLeaf(r).length > max) return joinNodes(l, r, birth)
  const [lRest, a] = popLast(l, birth)
  const [b, rRest] = popFirst(r, birth)
  return join(join(lRest, mergeLeaves(a, b, birth), birth), rRest, birth)
}

// ---------------------------------------------------------------- split

function rawSplit(n: Node, at: number, birth: number): [Node | null, Node | null] {
  if (at <= 0) return [null, n]
  if (at >= n.length) return [n, null]
  if (n.kind === 'leaf') return [sliceLeaf(n, 0, at, birth), sliceLeaf(n, at, n.length, birth)]
  if (at <= n.left.length) {
    const [a, b] = rawSplit(n.left, at, birth)
    return [a, join(b, n.right, birth)]
  }
  const [a, b] = rawSplit(n.right, at - n.left.length, birth)
  return [join(n.left, a, birth), b]
}

/** Splits in O(log n). Cutting a leaf can leave a small piece, so each cut edge restores P. */
function splitNode(n: Node, at: number, max: number, birth: number): [Node | null, Node | null] {
  let [l, r] = rawSplit(n, at, birth)
  if (l?.kind === 'branch') {
    const [rest, leaf] = popLast(l, birth)
    if (rest && lastLeaf(rest).length + leaf.length <= max) l = concatNodes(rest, leaf, max, birth)
  }
  if (r?.kind === 'branch') {
    const [leaf, rest] = popFirst(r, birth)
    if (rest && leaf.length + firstLeaf(rest).length <= max) r = concatNodes(leaf, rest, max, birth)
  }
  return [l, r]
}

// ---------------------------------------------------------------- building and lookup

function build(text: string, max: number, birth: number, runs: readonly number[] = [birth, text.length]): Node | null {
  const leaves: Leaf[] = []
  for (let i = 0; i < text.length; ) {
    let end = Math.min(i + max, text.length)
    const last = text.charCodeAt(end - 1)
    // Do not cut a surrogate pair (an emoji, for example) in half.
    if (end < text.length && end - i > 1 && last >= 0xd800 && last <= 0xdbff) end--
    leaves.push(makeLeaf(text.slice(i, end), sliceRuns(runs, i, end), birth))
    i = end
  }
  const tree = (lo: number, hi: number): Node => {
    if (hi - lo === 1) return leaves[lo]!
    const mid = (lo + hi) >>> 1
    return makeBranch(tree(lo, mid), tree(mid, hi), birth)
  }
  return leaves.length ? tree(0, leaves.length) : null
}

/** The leaf holding character `at`, and `at` relative to that leaf. */
function findLeaf(n: Node, at: number): [Leaf, number] {
  while (n.kind === 'branch') {
    if (at < n.left.length) n = n.left
    else {
      at -= n.left.length
      n = n.right
    }
  }
  return [n, at]
}

/** Path copying in its purest form: new leaf, new ancestors, everything else shared. */
function replaceLeaf(n: Node, at: number, leaf: Leaf, birth: number): Node {
  if (n.kind === 'leaf') return leaf
  return at < n.left.length
    ? makeBranch(replaceLeaf(n.left, at, leaf, birth), n.right, birth)
    : makeBranch(n.left, replaceLeaf(n.right, at - n.left.length, leaf, birth), birth)
}

function checkOffset(at: number, max: number): void {
  if (!Number.isInteger(at) || at < 0 || at > max) {
    throw new RangeError(`offset ${at} is outside 0..${max}`)
  }
}

// ---------------------------------------------------------------- public API

export class Rope {
  readonly root: Node | null
  readonly maxLeaf: number

  private constructor(root: Node | null, maxLeaf: number) {
    this.root = root
    this.maxLeaf = maxLeaf
  }

  static from(text: string, { maxLeaf = DEFAULT_MAX_LEAF, stamp = 0 }: RopeOptions = {}): Rope {
    if (!Number.isInteger(maxLeaf) || maxLeaf < 2) throw new RangeError('maxLeaf must be an integer >= 2')
    return new Rope(build(text, maxLeaf, stamp), maxLeaf)
  }

  /** Wraps an already-validated tree (used when loading from storage). */
  static fromRoot(root: Node | null, maxLeaf: number): Rope {
    return new Rope(root, maxLeaf)
  }

  get length(): number {
    return this.root?.length ?? 0
  }

  get lineCount(): number {
    return (this.root?.newlines ?? 0) + 1
  }

  get height(): number {
    return this.root?.height ?? 0
  }

  insert(at: number, text: string, stamp = 0): Rope {
    checkOffset(at, this.length)
    if (text === '') return this
    if (this.root && text.length < this.maxLeaf) {
      // Fast path: the leaf ending at (or containing) the caret has room.
      const probe = Math.max(0, at - 1)
      const [leaf, probeInLeaf] = findLeaf(this.root, probe)
      if (leaf.length + text.length <= this.maxLeaf) {
        const i = probeInLeaf + (at - probe)
        const runs = concatRuns(
          concatRuns(sliceRuns(leaf.runs, 0, i), [stamp, text.length]),
          sliceRuns(leaf.runs, i, leaf.length),
        )
        const next = makeLeaf(leaf.text.slice(0, i) + text + leaf.text.slice(i), runs, stamp)
        return this.with(replaceLeaf(this.root, probe, next, stamp))
      }
    }
    const middle = build(text, this.maxLeaf, stamp)
    if (!this.root) return this.with(middle)
    const [l, r] = splitNode(this.root, at, this.maxLeaf, stamp)
    return this.with(concatNodes(concatNodes(l, middle, this.maxLeaf, stamp), r, this.maxLeaf, stamp))
  }

  /** Removes the characters in [from, to). */
  delete(from: number, to: number, stamp = 0): Rope {
    this.checkRange(from, to)
    if (from === to || !this.root) return this
    const [leaf, i] = findLeaf(this.root, from)
    const start = from - i
    const end = start + leaf.length
    const left = leaf.length - (to - from)
    if (to <= end && left > 0) {
      // Fast path: the cut is inside one leaf, and neither neighbour could now absorb it.
      const fits = (at: number) => findLeaf(this.root!, at)[0].length + left <= this.maxLeaf
      if (!(start > 0 && fits(start - 1)) && !(end < this.length && fits(end))) {
        const j = i + (to - from)
        const runs = concatRuns(sliceRuns(leaf.runs, 0, i), sliceRuns(leaf.runs, j, leaf.length))
        const next = makeLeaf(leaf.text.slice(0, i) + leaf.text.slice(j), runs, stamp)
        return this.with(replaceLeaf(this.root, from, next, stamp))
      }
    }
    const [l, rest] = splitNode(this.root, from, this.maxLeaf, stamp)
    const r = rest && splitNode(rest, to - from, this.maxLeaf, stamp)[1]
    return this.with(concatNodes(l, r, this.maxLeaf, stamp))
  }

  /**
   * Replaces [from, to) with `source`'s text in [sFrom, sTo), keeping each copied character's
   * origin. Used by merge, so blame still names the version that really wrote the text.
   */
  replaceFrom(from: number, to: number, source: Rope, sFrom: number, sTo: number, stamp = 0): Rope {
    const text = source.slice(sFrom, sTo)
    const removed = this.delete(from, to, stamp)
    const middle = build(text, this.maxLeaf, stamp, source.origins(sFrom, sTo))
    if (!middle) return removed
    if (!removed.root) return this.with(middle)
    const [l, r] = splitNode(removed.root, from, this.maxLeaf, stamp)
    return this.with(concatNodes(concatNodes(l, middle, this.maxLeaf, stamp), r, this.maxLeaf, stamp))
  }

  /** Origins of [from, to) as runs: [version, count, version, count, ...]. O(log n + leaves read). */
  origins(from = 0, to = this.length): number[] {
    this.checkRange(from, to)
    const out: number[] = []
    const visit = (n: Node, base: number): void => {
      if (base >= to || base + n.length <= from) return
      if (n.kind === 'leaf') {
        // Append in place, joining a run that continues from the previous leaf. O(runs).
        const runs = sliceRuns(n.runs, Math.max(0, from - base), to - base)
        for (let i = 0; i < runs.length; i += 2) {
          if (out.length && out[out.length - 2] === runs[i]) out[out.length - 1]! += runs[i + 1]!
          else out.push(runs[i]!, runs[i + 1]!)
        }
      } else {
        visit(n.left, base)
        visit(n.right, base + n.left.length)
      }
    }
    if (this.root) visit(this.root, 0)
    return out
  }

  replace(from: number, to: number, text: string, stamp = 0): Rope {
    return this.delete(from, to, stamp).insert(from, text, stamp)
  }

  split(at: number, stamp = 0): [Rope, Rope] {
    checkOffset(at, this.length)
    if (!this.root) return [this, this]
    const [l, r] = splitNode(this.root, at, this.maxLeaf, stamp)
    return [this.with(l), this.with(r)]
  }

  concat(other: Rope, stamp = 0): Rope {
    if (other.maxLeaf !== this.maxLeaf) throw new RangeError('ropes must use the same maxLeaf')
    return this.with(concatNodes(this.root, other.root, this.maxLeaf, stamp))
  }

  charAt(at: number): string {
    const [leaf, i] = this.locate(at)
    return leaf.text[i]!
  }

  /** The version that wrote the character at `at`. */
  originAt(at: number): number {
    let [{ runs }, i] = this.locate(at)
    let r = 0
    while (i >= runs[r + 1]!) {
      i -= runs[r + 1]!
      r += 2
    }
    return runs[r]!
  }

  /** The text in [from, to). Visits only overlapping subtrees: O(log n + characters read). */
  slice(from = 0, to = this.length): string {
    this.checkRange(from, to)
    const parts: string[] = []
    const visit = (n: Node, base: number): void => {
      if (base >= to || base + n.length <= from) return
      if (n.kind === 'leaf') {
        parts.push(n.text.slice(Math.max(0, from - base), to - base))
      } else {
        visit(n.left, base)
        visit(n.right, base + n.left.length)
      }
    }
    if (this.root) visit(this.root, 0)
    return parts.join('')
  }

  /** Leaf texts in order, using an O(log n) stack. */
  *chunks(): Generator<string> {
    const stack: Node[] = this.root ? [this.root] : []
    for (let n = stack.pop(); n; n = stack.pop()) {
      if (n.kind === 'leaf') yield n.text
      else stack.push(n.right, n.left)
    }
  }

  toString(): string {
    return [...this.chunks()].join('')
  }

  positionAt(offset: number): Position {
    checkOffset(offset, this.length)
    const line = this.newlinesBefore(offset)
    return { line, column: offset - this.lineStart(line) }
  }

  offsetAt(line: number, column: number): number {
    if (!Number.isInteger(line) || line < 0 || line >= this.lineCount) {
      throw new RangeError(`line ${line} is outside 0..${this.lineCount - 1}`)
    }
    const start = this.lineStart(line)
    const end = line + 1 < this.lineCount ? this.lineStart(line + 1) - 1 : this.length
    checkOffset(column, end - start)
    return start + column
  }

  private with(root: Node | null): Rope {
    return new Rope(root, this.maxLeaf)
  }

  private checkRange(from: number, to: number): void {
    checkOffset(to, this.length)
    checkOffset(from, to)
  }

  private locate(at: number): [Leaf, number] {
    checkOffset(at, this.length - 1)
    return findLeaf(this.root!, at)
  }

  private newlinesBefore(offset: number): number {
    if (!this.root) return 0
    let n = this.root
    let count = 0
    while (n.kind === 'branch') {
      if (offset <= n.left.length) n = n.left
      else {
        offset -= n.left.length
        count += n.left.newlines
        n = n.right
      }
    }
    return count + countNewlines(n.text.slice(0, offset))
  }

  /** Offset of the first character of `line`: one past the line-th newline. */
  private lineStart(line: number): number {
    if (line === 0 || !this.root) return 0
    let n = this.root
    let base = 0
    while (n.kind === 'branch') {
      if (line <= n.left.newlines) n = n.left
      else {
        line -= n.left.newlines
        base += n.left.length
        n = n.right
      }
    }
    let i = -1
    for (; line > 0; line--) i = n.text.indexOf('\n', i + 1)
    return base + i + 1
  }
}
