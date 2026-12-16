/**
 * Branching version history over the persistent rope.
 *
 * Every version is a rope root, so opening any version is an array lookup. Editing an old
 * version adds a child, which makes a new branch; nothing is ever overwritten.
 *
 * Keystrokes are grouped ("coalesced") into versions. The newest version stays open while
 * typing continues, and closes (is sealed) on a pause, a word boundary, a caret jump, a
 * paste, a switch between typing and deleting, or navigation. A sealed version never
 * changes again.
 */
import { DEFAULT_MAX_LEAF, Rope } from './rope.ts'
import { planMerge, type Resolution } from './merge.ts'

export interface BlameSpan {
  from: number
  to: number
  version: number
  createdAt: number
}

export interface CoalesceOptions {
  /** A pause longer than this starts a new version. Default 1000 ms. */
  pauseMs?: number
  /** Start a new version when a word begins after whitespace. Default true. */
  breakOnWord?: boolean
  /** Most keystrokes in one version. Default 100. */
  maxEdits?: number
}

export interface HistoryOptions {
  coalesce?: CoalesceOptions
  maxLeaf?: number
  /** Clock in milliseconds; injectable for tests. Default Date.now. */
  now?: () => number
}

export interface EditSummary {
  inserted: number
  deleted: number
  /** Keystrokes grouped into this version. */
  edits: number
  /** Offset of the first edit. */
  from: number
  /** Up to 40 characters of what was typed, or else of what was deleted. */
  preview: string
}

export interface Version {
  /** Also the birth stamp of every rope node and character this version created. */
  readonly id: number
  readonly rope: Rope
  /** One parent today; a merge (Phase 3) will have two. Empty for version 0. */
  readonly parents: readonly number[]
  readonly createdAt: number
  readonly updatedAt: number
  readonly label?: string
  readonly summary: EditSummary
  readonly sealed: boolean
  /** Distance from version 0. */
  readonly depth: number
}

type Kind = 'insert' | 'delete' | 'replace'

/** What the open version needs to know to decide whether the next keystroke joins it. */
interface Open {
  id: number
  kind: Kind
  caret: number
  lastChar: string
}

const PREVIEW = 40
const isSpace = (ch: string) => /\s/.test(ch)

export class History {
  private readonly versions: Version[] = []
  private readonly childLists: number[][] = []
  /** The child that redo goes to: the one used most recently. */
  private readonly preferred: number[] = []
  /** Binary lifting: jumps[id][k] is the ancestor 2^k levels above id. */
  private readonly jumps: Int32Array[] = []
  private headId = 0
  private open: Open | null = null
  private readonly pauseMs: number
  private readonly breakOnWord: boolean
  private readonly maxEdits: number
  private readonly now: () => number

  private readonly maxLeafOption: number

  constructor(text = '', { coalesce = {}, maxLeaf = DEFAULT_MAX_LEAF, now = Date.now }: HistoryOptions = {}) {
    this.maxLeafOption = maxLeaf
    this.pauseMs = coalesce.pauseMs ?? 1000
    this.breakOnWord = coalesce.breakOnWord ?? true
    this.maxEdits = coalesce.maxEdits ?? 100
    this.now = now
    const t = now()
    this.add({
      id: 0, rope: Rope.from(text, { maxLeaf, stamp: 0 }), parents: [], createdAt: t, updatedAt: t,
      summary: { inserted: 0, deleted: 0, edits: 0, from: 0, preview: '' }, sealed: true, depth: 0,
    })
  }

  /**
   * Rebuilds a history from stored versions (all sealed), in id order. Used by the loader,
   * which has already validated ropes and parents.
   */
  static restore(versions: readonly Omit<Version, 'depth' | 'sealed'>[], head: number, options: HistoryOptions = {}): History {
    const h = new History('', options)
    h.versions.length = 0
    h.childLists.length = 0
    h.preferred.length = 0
    h.jumps.length = 0
    for (const v of versions) {
      const parent = v.parents[0]
      h.add({ ...v, sealed: true, depth: parent === undefined ? 0 : h.versions[parent]!.depth + 1 })
    }
    h.headId = head
    return h
  }

  /** Leaf size of every rope in this history. */
  get maxLeaf(): number {
    return this.maxLeafOption
  }

  // ------------------------------------------------------------ reading

  get head(): Version {
    return this.versions[this.headId]!
  }

  get size(): number {
    return this.versions.length
  }

  /** O(1). */
  version(id: number): Version {
    const v = this.versions[id]
    if (!Number.isInteger(id) || !v) throw new RangeError(`no version ${id}`)
    return v
  }

  text(id = this.headId): string {
    return this.version(id).rope.toString()
  }

  // ------------------------------------------------------------ editing

  insert(at: number, text: string): Version {
    return text === '' ? this.head : this.edit('insert', at, at, text)
  }

  delete(from: number, to: number): Version {
    return from === to ? this.head : this.edit('delete', from, to, '')
  }

  replace(from: number, to: number, text: string): Version {
    if (from === to) return this.insert(from, text)
    if (text === '') return this.delete(from, to)
    return this.edit('replace', from, to, text)
  }

  /** Closes the open version, for example when the caret moves or the editor loses focus. */
  seal(): void {
    if (!this.open) return
    this.update(this.open.id, { sealed: true })
    this.open = null
  }

  private edit(kind: Kind, from: number, to: number, text: string): Version {
    const time = this.now()
    const head = this.head
    const removed = head.rope.slice(from, to) // also validates the range before anything changes
    const joining = this.canJoin(kind, from, to, text, time)
    const id = joining ? head.id : this.versions.length
    const rope = head.rope.replace(from, to, text, id)
    const backspace = kind === 'delete' && joining && to === this.open!.caret

    if (joining) {
      const s = head.summary
      const preview = text
        ? (s.inserted ? s.preview : '') + text
        : backspace ? removed + s.preview : s.preview + removed
      this.update(id, {
        rope, updatedAt: time,
        summary: { ...s, inserted: s.inserted + text.length, deleted: s.deleted + removed.length, edits: s.edits + 1, preview: preview.slice(0, PREVIEW) },
      })
    } else {
      this.seal()
      this.add({
        id, rope, parents: [head.id], createdAt: time, updatedAt: time,
        summary: { inserted: text.length, deleted: removed.length, edits: 1, from, preview: (text || removed).slice(0, PREVIEW) },
        sealed: false, depth: head.depth + 1,
      })
      this.headId = id
    }
    this.open = { id, kind: joining ? this.open!.kind : kind, caret: from + text.length, lastChar: text.at(-1) ?? '' }
    // A paste (several characters at once) is a version of its own.
    if (kind === 'insert' && text.length > 1) this.seal()
    return this.head
  }

  private canJoin(kind: Kind, from: number, to: number, text: string, time: number): boolean {
    const o = this.open
    // Navigation always seals, so an open version is always the head.
    if (!o) return false
    const v = this.head
    if (time - v.updatedAt > this.pauseMs || v.summary.edits >= this.maxEdits) return false
    if (kind === 'insert') {
      if (text.length !== 1 || o.kind === 'delete' || from !== o.caret) return false
      return !(this.breakOnWord && isSpace(o.lastChar) && !isSpace(text))
    }
    if (kind === 'delete') return o.kind === 'delete' && (to === o.caret || from === o.caret)
    return false
  }

  // ------------------------------------------------------------ navigation

  /** Makes a version current in O(1). The next edit there starts a branch if it has children. */
  checkout(id: number): Version {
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
  undo(): Version {
    const parent = this.parent(this.headId)
    if (parent === null) {
      this.seal()
      return this.head
    }
    return this.checkout(parent)
  }

  redo(): Version {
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

  // ------------------------------------------------------------ bookmarks

  bookmark(id: number, label: string): Version {
    const name = label.trim()
    if (!name) throw new RangeError('a bookmark needs a label')
    if (this.open?.id === id) this.seal()
    this.version(id)
    return this.update(id, { label: name })
  }

  unbookmark(id: number): Version {
    const { label: _drop, ...rest } = this.version(id)
    this.versions[id] = Object.freeze(rest)
    return rest
  }

  bookmarks(): Version[] {
    return this.versions.filter((v) => v.label !== undefined)
  }

  // ------------------------------------------------------------ internals

  private add(v: Version): void {
    this.versions.push(Object.freeze(v))
    this.childLists.push([])
    const parent = v.parents[0]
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

  private update(id: number, change: Partial<Version>): Version {
    const v = Object.freeze({ ...this.versions[id]!, ...change })
    this.versions[id] = v
    return v
  }
  /**
   * Merges `theirs` into `ours`, creating a version with parents [ours, theirs] and making
   * it current. Conflicts (see `planMerge`) need one resolution each, in order.
   */
  merge(ours: number, theirs: number, resolutions: readonly Resolution[] = []): Version {
    if (this.contains(ours, theirs)) throw new RangeError(`version ${ours} already contains ${theirs}`)
    const plan = planMerge(this, ours, theirs)
    if (resolutions.length !== plan.conflicts.length) {
      throw new RangeError(`${plan.conflicts.length} conflict(s) need resolving, ${resolutions.length} resolution(s) given`)
    }
    this.seal()
    const id = this.versions.length
    const b = this.version(theirs).rope
    type Step = { aFrom: number; aTo: number; bFrom: number; bTo: number; text?: string }
    const steps: Step[] = [...plan.takeTheirs]
    plan.conflicts.forEach((c, i) => {
      const r = resolutions[i]!
      if (r === 'theirs') steps.push(c)
      else if (r === 'both') steps.push({ aFrom: c.aTo, aTo: c.aTo, bFrom: c.bFrom, bTo: c.bTo })
      else if (r !== 'ours') steps.push({ aFrom: c.aFrom, aTo: c.aTo, bFrom: 0, bTo: 0, text: r.text })
    })
    // Apply right to left so earlier offsets in ours stay valid.
    let rope = this.version(ours).rope
    for (const s of steps.sort((x, y) => y.aFrom - x.aFrom)) {
      rope = s.text === undefined ? rope.replaceFrom(s.aFrom, s.aTo, b, s.bFrom, s.bTo, id) : rope.replace(s.aFrom, s.aTo, s.text, id)
    }
    const time = this.now()
    this.add({
      id, rope, parents: [ours, theirs], createdAt: time, updatedAt: time,
      summary: { inserted: 0, deleted: 0, edits: 0, from: 0, preview: `Merge of ${theirs} into ${ours}` },
      sealed: true, depth: this.version(ours).depth + 1,
    })
    this.headId = id
    return this.head
  }

  /** Who wrote each part of [from, to) in version `id`: one span per run of the same version. */
  blame(id: number, from = 0, to?: number): BlameSpan[] {
    const rope = this.version(id).rope
    const runs = rope.origins(from, to ?? rope.length)
    const out: BlameSpan[] = []
    for (let i = 0, at = from; i < runs.length; i += 2) {
      const version = runs[i]!
      out.push({ from: at, to: at + runs[i + 1]!, version, createdAt: this.version(version).createdAt })
      at += runs[i + 1]!
    }
    return out
  }
}
