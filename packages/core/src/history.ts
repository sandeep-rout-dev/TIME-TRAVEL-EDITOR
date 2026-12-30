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
import { type GraphVersion, VersionGraph } from './graph.ts'
import { DEFAULT_MAX_LEAF, Rope } from './rope.ts'
import { type MergePlan, mergeSteps, planMerge, type Resolution } from './merge.ts'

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

/** Text in [from, to) becomes `text`. Offsets are from before the edit. */
export interface TextChange {
  from: number
  to: number
  text: string
}

export interface ApplyOptions {
  /** Set while an input method composes text: the same number for every update of one word. */
  composition?: number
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

export interface Version extends GraphVersion {
  /** Also the birth stamp of every rope node and character this version created. */
  readonly id: number
  readonly rope: Rope
  readonly summary: EditSummary
}

type Kind = 'insert' | 'delete' | 'replace'

/** What the open version needs to know to decide whether the next keystroke joins it. */
interface Open {
  id: number
  kind: Kind
  caret: number
  lastChar: string
  compose?: Compose
}

/** Text an input method is still composing, inside the open version. */
interface Compose {
  id: number
  from: number
  to: number
  /** The version's summary without the composed text. */
  base: EditSummary
}

const PREVIEW = 40
const isSpace = (ch: string) => /\s/.test(ch)
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** One visible character, which is what one key press makes: an emoji can be many code units. */
function isOneCharacter(text: string): boolean {
  if (text.length === 1) return true
  if (text.length === 0 || text.length > 64) return false
  const [first] = segmenter.segment(text)
  return first!.segment.length === text.length
}

export class History extends VersionGraph<Version> {
  private open: Open | null = null
  private pauseMs = 1000
  private breakOnWord = true
  private maxEdits = 100
  private readonly now: () => number

  private readonly maxLeafOption: number

  constructor(text = '', { coalesce = {}, maxLeaf = DEFAULT_MAX_LEAF, now = Date.now }: HistoryOptions = {}) {
    super()
    this.maxLeafOption = maxLeaf
    this.configure(coalesce)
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
    h.clear()
    for (const v of versions) {
      const parent = v.parents[0]
      h.add({ ...v, sealed: true, depth: parent === undefined ? 0 : h.versions[parent]!.depth + 1 })
    }
    h.headId = head
    return h
  }

  /** Changes how keystrokes are grouped from now on. Options left out stay as they are. */
  configure({ pauseMs = this.pauseMs, breakOnWord = this.breakOnWord, maxEdits = this.maxEdits }: CoalesceOptions): void {
    this.pauseMs = pauseMs
    this.breakOnWord = breakOnWord
    this.maxEdits = maxEdits
  }

  /** Leaf size of every rope in this history. */
  get maxLeaf(): number {
    return this.maxLeafOption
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

  /**
   * Applies everything one user action changed, as one version: a multi-cursor edit, a
   * replace-all, or one update of a word being composed with an input method. The changes
   * must be in order and must not overlap.
   */
  apply(changes: readonly TextChange[], { composition }: ApplyOptions = {}): Version {
    const length = this.head.rope.length
    let end = 0
    for (const { from, to } of changes) {
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < end || to < from || to > length) {
        throw new RangeError(`change ${from}..${to} is out of order or outside 0..${length}`)
      }
      end = to
    }
    const real = changes.filter((c) => c.to > c.from || c.text !== '')
    if (real.length === 0) return this.head
    if (real.length > 1) return this.applyMany(real)
    const c = real[0]!
    return composition === undefined ? this.replace(c.from, c.to, c.text) : this.compose(c, composition)
  }

  private applyMany(changes: readonly TextChange[]): Version {
    const id = this.versions.length
    const head = this.head
    const first = changes[0]!
    const preview = (first.text || head.rope.slice(first.from, first.to)).slice(0, PREVIEW)
    let rope = head.rope
    let inserted = 0
    let deleted = 0
    // Right to left, so earlier offsets stay valid.
    for (const c of changes.toReversed()) {
      rope = rope.replace(c.from, c.to, c.text, id)
      inserted += c.text.length
      deleted += c.to - c.from
    }
    this.seal()
    this.addEdit(id, rope, { inserted, deleted, edits: 1, from: first.from, preview }, true)
    return this.head
  }

  /**
   * One update from an input method. Each update replaces part of the word so far, so joining
   * them by the usual typing rules would leave a version per update.
   */
  private compose(c: TextChange, composition: number): Version {
    const word = this.open?.compose
    if (word?.id === composition && c.from >= word.from && c.to <= word.to) {
      const head = this.head
      const rope = head.rope.replace(c.from, c.to, c.text, head.id)
      const to = word.to + c.text.length - (c.to - c.from)
      const text = rope.slice(word.from, to)
      this.update(head.id, {
        rope, updatedAt: this.now(),
        summary: { ...word.base, inserted: word.base.inserted + text.length, edits: word.base.edits + 1, preview: (word.base.preview + text).slice(0, PREVIEW) },
      })
      this.open = { id: head.id, kind: text ? 'insert' : this.open!.kind, caret: to, lastChar: text.at(-1) ?? '', compose: { ...word, to } }
      return this.head
    }
    const before = this.head
    const v = this.edit(c.to === c.from ? 'insert' : c.text ? 'replace' : 'delete', c.from, c.to, c.text, true)
    const joined = v.id === before.id
    const base = joined ? before.summary : { ...v.summary, inserted: 0, edits: 0, preview: '' }
    this.open!.compose = { id: composition, from: c.from, to: c.from + c.text.length, base: base.inserted ? base : { ...base, preview: '' } }
    return v
  }

  /** Closes the open version, for example when the caret moves or the editor loses focus. */
  seal(): void {
    if (!this.open) return
    this.update(this.open.id, { sealed: true })
    this.open = null
  }

  private edit(kind: Kind, from: number, to: number, text: string, composing = false): Version {
    const time = this.now()
    const head = this.head
    const removed = head.rope.slice(from, to) // also validates the range before anything changes
    const joining = this.canJoin(kind, from, to, text, time, composing)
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
      this.addEdit(id, rope, { inserted: text.length, deleted: removed.length, edits: 1, from, preview: (text || removed).slice(0, PREVIEW) }, false, time)
    }
    this.open = { id, kind: joining ? this.open!.kind : kind, caret: from + text.length, lastChar: text.at(-1) ?? '' }
    // A paste (several characters at once) is a version of its own.
    if (kind === 'insert' && !composing && !isOneCharacter(text)) this.seal()
    return this.head
  }

  /** Adds a child of the head and makes it current. */
  private addEdit(id: number, rope: Rope, summary: EditSummary, sealed: boolean, time = this.now()): void {
    this.add({ id, rope, parents: [this.headId], createdAt: time, updatedAt: time, summary, sealed, depth: this.head.depth + 1 })
    this.headId = id
  }

  private canJoin(kind: Kind, from: number, to: number, text: string, time: number, composing: boolean): boolean {
    const o = this.open
    // Navigation always seals, so an open version is always the head.
    if (!o) return false
    const v = this.head
    if (time - v.updatedAt > this.pauseMs || v.summary.edits >= this.maxEdits) return false
    if (kind === 'insert') {
      if (!(composing || isOneCharacter(text)) || o.kind === 'delete' || from !== o.caret) return false
      return !(this.breakOnWord && isSpace(o.lastChar) && !isSpace(text[0]!))
    }
    if (kind === 'delete') return o.kind === 'delete' && (to === o.caret || from === o.caret)
    return false
  }

  /**
   * Merges `theirs` into `ours`, creating a version with parents [ours, theirs] and making
   * it current. Conflicts (see `planMerge`) need one resolution each, in order.
   */
  merge(ours: number, theirs: number, resolutions: readonly Resolution[] = []): Version {
    if (this.contains(ours, theirs)) throw new RangeError(`version ${ours} already contains ${theirs}`)
    return this.mergeAs(planMerge(this, ours, theirs), resolutions)
  }

  /** `merge` with a plan made before. */
  mergeAs(plan: MergePlan, resolutions: readonly Resolution[]): Version {
    const { ours, theirs } = plan
    if (resolutions.length !== plan.conflicts.length) {
      throw new RangeError(`${plan.conflicts.length} conflict(s) need resolving, ${resolutions.length} resolution(s) given`)
    }
    this.seal()
    const id = this.versions.length
    const b = this.version(theirs).rope
    let rope = this.version(ours).rope
    // Right to left, so earlier offsets in ours stay valid.
    for (const s of mergeSteps(plan).toReversed()) {
      const r = s.conflict === undefined ? 'theirs' : resolutions[s.conflict]!
      if (r === 'theirs') rope = rope.replaceFrom(s.aFrom, s.aTo, b, s.bFrom, s.bTo, id)
      else if (r === 'both') rope = rope.replaceFrom(s.aTo, s.aTo, b, s.bFrom, s.bTo, id)
      else if (r !== 'ours') rope = rope.replace(s.aFrom, s.aTo, r.text, id)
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
