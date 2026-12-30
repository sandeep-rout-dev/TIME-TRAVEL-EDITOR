/**
 * The files of a project at one moment: a persistent map from file number to state.
 *
 * A radix tree with 16 children per node. Changing one file copies the few nodes above it
 * and shares the rest, so keeping the state of every entry of a long history stays cheap,
 * and comparing two entries skips whatever they share.
 */
export interface FileState {
  readonly path: string
  /** A version of the file's own history. */
  readonly version: number
}

type Slot = FileState | Slots | undefined
type Slots = readonly Slot[]

const BITS = 4
const WIDTH = 1 << BITS
const NOTHING: Slots = Object.freeze([])

export class FileTree {
  static readonly empty = new FileTree(NOTHING, 1, 0)
  /** At height 1 the slots hold states, above that they hold nodes. */
  private readonly root: Slots
  private readonly height: number
  readonly size: number

  private constructor(root: Slots, height: number, size: number) {
    this.root = root
    this.height = height
    this.size = size
  }

  get(file: number): FileState | undefined {
    if (file >= WIDTH ** this.height) return undefined
    let slot: Slot = this.root
    for (let h = this.height - 1; h >= 0 && slot; h--) slot = (slot as Slots)[(file >>> (h * BITS)) & (WIDTH - 1)]
    return slot as FileState | undefined
  }

  /** `null` takes the file out. */
  set(file: number, state: FileState | null): FileTree {
    const before = this.get(file)
    if (!before && !state) return this
    let { root, height } = this
    while (file >= WIDTH ** height) {
      root = [root]
      height++
    }
    const put = (node: Slots, h: number): Slots => {
      const copy = node.slice()
      const i = (file >>> (h * BITS)) & (WIDTH - 1)
      copy[i] = h === 0 ? state ?? undefined : put((copy[i] as Slots | undefined) ?? NOTHING, h - 1)
      return copy
    }
    return new FileTree(put(root, height - 1), height, this.size + (state ? 1 : 0) - (before ? 1 : 0))
  }

  /** Files in order of their number. */
  * entries(): Generator<[file: number, state: FileState]> {
    function* walk(node: Slots, h: number, base: number): Generator<[number, FileState]> {
      for (let i = 0; i < node.length; i++) {
        const slot = node[i]
        if (!slot) continue
        const at = base + i * WIDTH ** h
        if (h === 0) yield [at, slot as FileState]
        else yield* walk(slot as Slots, h - 1, at)
      }
    }
    yield* walk(this.root, this.height - 1, 0)
  }

  /** Files that are not the same in `other`: changed, added or gone. Skips everything shared. */
  changed(other: FileTree): number[] {
    const out: number[] = []
    const walk = (a: Slot, b: Slot, h: number, base: number): void => {
      if (a === b) return
      if (h < 0) {
        const [x, y] = [a, b] as [FileState | undefined, FileState | undefined]
        if (x?.path !== y?.path || x?.version !== y?.version) out.push(base)
        return
      }
      const [x, y] = [(a ?? NOTHING) as Slots, (b ?? NOTHING) as Slots]
      for (let i = 0; i < Math.max(x.length, y.length); i++) walk(x[i], y[i], h - 1, base + i * WIDTH ** h)
    }
    const height = Math.max(this.height, other.height)
    const lifted = (t: FileTree) => {
      let { root } = t
      for (let h = t.height; h < height; h++) root = [root]
      return root
    }
    walk(lifted(this), lifted(other), height - 1, 0)
    return out
  }

  private nodes(): Set<Slots> {
    const out = new Set<Slots>()
    const walk = (node: Slots, h: number) => {
      out.add(node)
      if (h > 0) for (const slot of node) if (slot) walk(slot as Slots, h - 1)
    }
    walk(this.root, this.height - 1)
    return out
  }

  nodeCount(): number {
    return this.nodes().size
  }

  /** How much of this tree is shared with `other`, for the page that shows the data structures. */
  sharedWith(other: FileTree): { shared: number; own: number } {
    const mine = this.nodes()
    const theirs = other.nodes()
    const shared = [...mine].filter((n) => theirs.has(n)).length
    return { shared, own: mine.size - shared }
  }
}
