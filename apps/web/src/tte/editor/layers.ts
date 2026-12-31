/**
 * What the history says about the code on screen, drawn over it: the age of every word, how often
 * each line changed, or the lines that are gone. One layer at a time.
 */
import { type GoneBlock, LineStory, type Project, type Rope } from '@rootline/core'
import { type Extension, type Range, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, gutter, GutterMarker, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view'
import { moment } from '../format.ts'
import { ages, heat, pointsOf, since, type Span } from '../studio/lines.ts'
import type { Steps } from '../timeline/steps.ts'

export const LAYERS = [['none', 'Only the code'], ['ages', 'Word ages'], ['heat', 'Heatmap'], ['gone', 'Deleted lines']] as const
export type Layer = (typeof LAYERS)[number][0]
export const AGES = 5
const HEATS = 4
const SLICE = 6
/** While someone types, lines are followed again only after a rest this long. */
const REST = 400

/** What the layers need from the workspace. */
export interface Painted {
  readonly project: Project
  readonly shown: number
  readonly writable: boolean
  /** The editors that show a file, and the version of it that is on screen. */
  onScreen(): { view: EditorView; file: number; version: number }[]
  look(entry: number): void
  /** `after`: the lines stood after everything that is left. */
  bringBack(view: EditorView, at: number, text: string, after: boolean): void
}

const paint = StateEffect.define<DecorationSet>()
const painted = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (set, tr) => tr.effects.reduce((s, e) => (e.is(paint) ? e.value : s), set.map(tr.changes)),
  provide: (f) => EditorView.decorations.from(f),
})

class Times extends GutterMarker {
  readonly n: number
  constructor(n: number) {
    super()
    this.n = n
  }

  override eq(other: Times): boolean {
    return other.n === this.n
  }

  override toDOM(): Node {
    return document.createTextNode(`${this.n}×`)
  }
}

/** The number beside each line, read from the same marks that tint it. */
const heats = gutter({
  class: 'cm-heats',
  lineMarker: (view, line) => {
    let n = 0
    view.state.field(painted).between(line.from, line.from, (_from, _to, d) => { n = (d.spec as { times?: number }).times ?? n })
    return n > 0 ? new Times(n) : null
  },
  lineMarkerChange: (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(paint))),
  initialSpacer: () => new Times(88),
})

class Deleted extends WidgetType {
  readonly block: GoneBlock
  readonly when: string
  readonly host: Painted
  readonly active: boolean
  readonly after: boolean
  constructor(block: GoneBlock, host: Painted, after: boolean) {
    super()
    this.block = block
    this.after = after
    this.when = moment(host.project.version(block.moment).updatedAt)
    this.host = host
    this.active = host.writable
  }

  override eq(other: Deleted): boolean {
    return other.active === this.active && other.after === this.after && other.when === this.when && other.block.moment === this.block.moment && other.block.text.join('\n') === this.block.text.join('\n')
  }

  toDOM(view: EditorView): HTMLElement {
    const { block } = this
    const box = document.createElement('div')
    box.className = 'cm-ghost'
    box.setAttribute('role', 'group')
    box.setAttribute('aria-label', `Deleted ${this.when}`)
    const code = document.createElement('div')
    code.className = 'cm-ghosttext'
    code.textContent = block.text.join('\n')
    const bar = document.createElement('div')
    bar.className = 'cm-ghostbar'
    const button = (text: string, act: () => void) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, className: 'b small' })
      b.onclick = act
      return b
    }
    bar.append(Object.assign(document.createElement('span'), { textContent: `Deleted ${this.when}` }))
    if (this.active) bar.append(button('Bring back', () => this.host.bringBack(view, view.posAtDOM(box), block.text.join('\n'), this.after)))
    bar.append(button('Go there', () => this.host.look(block.moment)))
    box.append(bar, code)
    return box
  }

  override get estimatedHeight(): number {
    return this.block.text.length * 22 + 34
  }

  /** The buttons work by themselves. */
  override ignoreEvent(): boolean {
    return true
  }
}

const tints = Array.from({ length: AGES }, (_, i) => Decoration.mark({ class: `age age-${i}` }))

export class Layers {
  private readonly host: Painted
  private readonly wordAges: Extension
  layer: Layer = 'none'
  span: Span = 'all'
  private steps: Steps | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  /** The last story of each file, for the version it was told up to. */
  private readonly known = new Map<number, { rope: Rope; shown: number; steps: Steps; story: LineStory }>()
  /** Told when the heat or the deleted lines on screen are up to date. */
  onDrawn: (() => void) | null = null
  busy = false
  /** How many lines or blocks are marked. Null if it could not be worked out. */
  count: number | null = 0

  constructor(host: Painted) {
    this.host = host
    this.wordAges = wordAges(host)
  }

  /** Part of every editor. */
  readonly base: Extension = painted

  /** Changes with the layer. */
  get extension(): Extension {
    return this.layer === 'heat' ? heats : this.layer === 'ages' ? this.wordAges : []
  }

  choose(layer: Layer): void {
    this.layer = layer
    this.known.clear()
    this.clear()
    this.plan(0)
  }

  setSpan(span: Span): void {
    this.span = span
    this.plan(0)
  }

  setSteps(steps: Steps): void {
    this.steps = steps
    this.plan(REST)
  }

  stop(): void {
    clearTimeout(this.timer)
  }

  /** Takes the marks off, for example before another text comes on screen. */
  clear(): void {
    for (const { view } of this.host.onScreen()) this.wipe(view)
  }

  wipe(view: EditorView): void {
    if (view.state.field(painted, false)?.size) view.dispatch({ effects: paint.of(Decoration.none) })
  }

  /** Follows the lines of the files on screen and then draws. Starts over if called again before that. */
  plan(delay: number): void {
    clearTimeout(this.timer)
    if (this.layer !== 'heat' && this.layer !== 'gone') {
      this.busy = false
      return
    }
    this.busy = true
    this.timer = setTimeout(() => this.work(), delay)
  }

  private work(): void {
    try {
      if (!this.follow()) return
      this.draw()
    } catch (e) {
      console.error(e)
      this.clear()
      this.count = null
    }
    this.busy = false
    this.onDrawn?.()
  }

  /** Reads on for one slice. False if there is more to do. */
  private follow(): boolean {
    const { steps } = this
    if (!steps) return false
    const until = performance.now() + SLICE
    const { shown } = this.host
    for (const { file, version } of this.host.onScreen()) {
      const h = this.host.project.history(file)
      const { rope } = h.version(version) // a version that is still being typed changes its text, not its number
      let known = this.known.get(file)
      if (known?.rope !== rope || known.shown !== shown || known.steps !== steps) {
        const points = pointsOf(steps, file, shown)
        known = { rope, shown, steps, story: known ? known.story.goOn(points) : new LineStory(h, points) }
        this.known.set(file, known)
      }
      if (!known.story.advance(until)) {
        this.timer = setTimeout(() => this.work(), 0)
        return false
      }
    }
    return true
  }

  private draw(): void {
    const { project, shown } = this.host
    let count = 0
    for (const { view, file } of this.host.onScreen()) {
      const { doc } = view.state
      const { story } = this.known.get(file)!
      const { lines } = story
      if (lines.length !== doc.lines) throw new Error(`${lines.length} lines were followed, ${doc.lines} are shown`)
      const marks: Range<Decoration>[] = []
      if (this.layer === 'heat') {
        const times = heat(project, lines, since(this.span))
        const most = times.reduce((a, b) => Math.max(a, b), 0)
        times.forEach((n, i) => {
          if (n === 0) return
          count++
          marks.push(Decoration.line({ class: `heat-${Math.max(1, Math.ceil((n / most) * HEATS))}`, times: n }).range(doc.line(i + 1).from))
        })
      } else {
        for (const block of story.gone()) {
          if (block.moment === shown && shown !== project.head.id) continue // the marks of the moment show it already
          count++
          const last = block.before >= doc.lines
          marks.push(Decoration.widget({ widget: new Deleted(block, this.host, last), block: true, side: last ? 1 : -1 }).range(last ? doc.length : doc.line(block.before + 1).from))
        }
      }
      view.dispatch({ effects: paint.of(Decoration.set(marks, true)) })
    }
    this.count = count
  }
}

/** The age of every word. Only for the part on screen, so a long file costs no more than a short one to scroll. */
function wordAges(host: Painted): Extension {
  const read = (view: EditorView, old: DecorationSet): DecorationSet => {
    const here = host.onScreen().find((e) => e.view === view)
    if (!here) return Decoration.none
    const { rope } = host.project.history(here.file).version(here.version)
    if (rope.length !== view.state.doc.length) return old // the other editor is a moment ahead
    const steps = ages(rope.origins().filter((_, i) => i % 2 === 0), AGES)
    const marks: Range<Decoration>[] = []
    for (const { from, to } of view.visibleRanges) {
      const runs = rope.origins(from, to)
      for (let i = 0, at = from; i < runs.length; at += runs[i + 1]!, i += 2) marks.push(tints[steps.get(runs[i]!)!]!.range(at, at + runs[i + 1]!))
    }
    return Decoration.set(marks)
  }
  return ViewPlugin.fromClass(class {
    marks: DecorationSet
    constructor(view: EditorView) {
      this.marks = read(view, Decoration.none)
    }

    update(u: ViewUpdate): void {
      // Any transaction may be the one that brings another version on screen.
      if (u.docChanged || u.viewportChanged || u.transactions.length > 0) this.marks = read(u.view, this.marks.map(u.changes))
    }
  }, { decorations: (v) => v.marks })
}
