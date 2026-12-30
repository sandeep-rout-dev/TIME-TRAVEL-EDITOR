/**
 * The graph of versions that a file's history and a project's history share: branches,
 * undo and redo, common ancestors, named lines and bookmarks.
 *
 * Ids count up from 0, and a parent always has a smaller id than its child.
 */
export interface GraphVersion {
  readonly id: number
  /** Two for a merge. Empty for version 0. */
  readonly parents: readonly number[]
  readonly createdAt: number
  readonly updatedAt: number
  readonly label?: string
  /** A sealed version never changes again, apart from its label. Only the head can be open. */
  readonly sealed: boolean
  /** Distance from version 0. */
  readonly depth: number
}

export abstract class VersionGraph<T extends GraphVersion> {
  protected readonly versions: T[] = []
  private readonly childLists: number[][] = []
  /** The child that redo goes to: the one used most recently. */
  private readonly preferred: number[] = []
  /** Binary lifting: jumps[id][k] is the ancestor 2^k levels above id. */
  private readonly jumps: Int32Array[] = []
  /** The line (branch, as a map draws it) of each version, named by the line's first version. */
  private readonly lineIds: number[] = []
  private readonly starts: number[] = []
  private readonly names = new Map<number, string>()
  protected headId = 0

  /** Closes the open version, if there is one. */
  abstract seal(): void

  get head(): T {
    return this.versions[this.headId]!
  }

  get size(): number {
    return this.versions.length
  }

  /** O(1). */
  version(id: number): T {
    const v = this.versions[id]
    if (!Number.isInteger(id) || !v) throw new RangeError(`no version ${id}`)
    return v
  }

  // ------------------------------------------------------------ navigation

  /** Makes a version current in O(1). The next edit there starts a branch if it has children. */
  checkout(id: number): T {
    this.version(id)
    this.seal()
    const parent = this.parent(id)
    if (parent !== null) this.preferred[parent] = id
    this.headId = id
    return this.head
  }

  /**
   * Moves to the parent. Redo finds the way back because arriving at any version (by
   * creating it or checking it out) already made it its parent's preferred child.
   */
  undo(): T {
    const parent = this.parent(this.headId)
    if (parent === null) {
      this.seal()
      return this.head
    }
    return this.checkout(parent)
  }

  redo(): T {
    this.seal()
    const kids = this.childLists[this.headId]!
    if (kids.length === 0) return this.head
    return this.checkout(this.preferred[this.headId] ?? kids.at(-1)!)
  }

  parent(id: number): number | null {
    return this.version(id).parents[0] ?? null
  }

  children(id: number): readonly number[] {
    this.version(id)
    return this.childLists[id]!
  }

  /** Versions with no children: the ends of all branches. */
  tips(): number[] {
    return this.childLists.flatMap((kids, id) => (kids.length ? [] : [id]))
  }

  /** Versions from 0 down to `id`. O(depth). */
  path(id: number): number[] {
    const out: number[] = []
    for (let v: number | null = id; v !== null; v = this.parent(v)) out.push(v)
    return out.reverse()
  }

  /** The ancestor of `id` at `depth`, in O(log depth) using binary lifting. */
  ancestorAt(id: number, depth: number): number {
    const own = this.version(id).depth
    if (!Number.isInteger(depth) || depth < 0 || depth > own) throw new RangeError(`depth ${depth} is outside 0..${own}`)
    let v = id
    for (let up = own - depth, k = 0; up > 0; up >>= 1, k++) {
      if (up & 1) v = this.jumps[v]![k]!
    }
    return v
  }

  /**
   * Lowest common ancestor in O(log depth), following first parents only. Diff needs this
   * one: ropes are built from the first parent, which is what makes birth stamps valid.
   * Merging uses `mergeBase`, which follows every parent.
   */
  lca(a: number, b: number): number {
    const da = this.version(a).depth
    const db = this.version(b).depth
    if (da > db) a = this.ancestorAt(a, db)
    else b = this.ancestorAt(b, da)
    if (a === b) return a
    // Lift both by the largest jumps that keep them apart; they then sit just below the answer.
    for (let k = this.jumps[a]!.length - 1; k >= 0; k--) {
      const ja = this.jumps[a]![k]
      const jb = this.jumps[b]![k]
      if (ja !== undefined && ja !== jb) {
        a = ja
        b = jb!
      }
    }
    return this.parent(a)!
  }

  /** Whether `a` lies on the first-parent line of `b`. See `contains` for merged-in history. */
  isAncestor(a: number, b: number): boolean {
    const d = this.version(a).depth
    return d <= this.version(b).depth && this.ancestorAt(b, d) === a
  }

  /** Whether `version` already includes all of `other`, directly or through a merge. O(V) worst case. */
  contains(version: number, other: number): boolean {
    this.version(other)
    return this.isAncestor(other, version) || this.mergeBase(version, other) === other
  }

  /**
   * The newest version both `a` and `b` include, following every parent, so a branch merged
   * before is compared from that merge and not from where it first split. O(V) worst case.
   *
   * Parents always have smaller ids than children, so scanning ids downwards visits each
   * version after all its descendants: the first one reached from both sides is the answer.
   */
  mergeBase(a: number, b: number): number {
    this.version(a)
    this.version(b)
    const reached = new Uint8Array(Math.max(a, b) + 1) // bit 1: from a, bit 2: from b
    reached[a]! |= 1
    reached[b]! |= 2
    for (let id = reached.length - 1; id > 0; id--) {
      if (reached[id] === 3) return id
      if (reached[id]) for (const p of this.versions[id]!.parents) reached[p]! |= reached[id]!
    }
    return 0
  }

  // ------------------------------------------------------------ lines

  /**
   * The line a version is on, as the id of that line's first version; 0 is the main line.
   * A version's first child continues its line and later children start new ones, so a
   * version never changes line. A merge is a child only of the version it was merged into.
   */
  lineOf(id: number): number {
    this.version(id)
    return this.lineIds[id]!
  }

  /** All lines, oldest first. */
  lines(): readonly number[] {
    return this.starts
  }

  /** Names the user gave. See `lineName` for what to show. */
  get lineNames(): ReadonlyMap<number, string> {
    return this.names
  }

  lineName(line: number): string {
    const i = this.starts.indexOf(line)
    if (i === -1) throw new RangeError(`no line ${line}`)
    return this.names.get(line) ?? (i === 0 ? 'Main' : `Branch ${i + 1}`)
  }

  /** An empty name brings the default one back. */
  nameLine(line: number, name: string): void {
    if (!this.starts.includes(line)) throw new RangeError(`no line ${line}`)
    const n = name.trim()
    if (n) this.names.set(line, n)
    else this.names.delete(line)
  }

  // ------------------------------------------------------------ bookmarks

  bookmark(id: number, label: string): T {
    const name = label.trim()
    if (!name) throw new RangeError('a bookmark needs a label')
    if (!this.version(id).sealed) this.seal()
    return this.update(id, { label: name } as Partial<T>)
  }

  unbookmark(id: number): T {
    const { label: _drop, ...rest } = this.version(id)
    return this.versions[id] = Object.freeze(rest as unknown as T)
  }

  bookmarks(): T[] {
    return this.versions.filter((v) => v.label !== undefined)
  }

  // ------------------------------------------------------------ internals

  protected add(v: T): void {
    this.versions.push(Object.freeze(v))
    this.childLists.push([])
    const parent = v.parents[0]
    const startsLine = parent === undefined || this.childLists[parent]!.some((c) => this.versions[c]!.parents[0] === parent)
    this.lineIds.push(startsLine ? v.id : this.lineIds[parent]!)
    if (startsLine) this.starts.push(v.id)
    const jumps: number[] = []
    for (const p of v.parents) this.childLists[p]!.push(v.id)
    if (parent !== undefined) {
      this.preferred[parent] = v.id
      for (let k = 0, a: number | undefined = parent; a !== undefined; k++) {
        jumps.push(a)
        a = this.jumps[a]![k]
      }
    }
    this.jumps.push(Int32Array.from(jumps))
  }

  protected update(id: number, change: Partial<T>): T {
    const v = Object.freeze({ ...this.versions[id]!, ...change })
    this.versions[id] = v
    return v
  }

  /** Empties the graph, so that stored versions can be added to it. */
  protected clear(): void {
    for (const list of [this.versions, this.childLists, this.preferred, this.jumps, this.lineIds, this.starts]) list.length = 0
    this.names.clear()
  }
}
