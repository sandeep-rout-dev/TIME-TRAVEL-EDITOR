/** What can be drawn over the text. Only the part on screen is ever looked at. */
import { findAll, type History } from '@rootline/core'
import { type Extension, RangeSetBuilder } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'

const match = Decoration.mark({ class: 'find' })
const chosen = Decoration.mark({ class: 'find find-now' })

/** Marks every match of a search. The one that is selected gets an outline. */
export function matchMarks(query: string, caseSensitive: boolean): Extension {
  const build = (view: EditorView): DecorationSet => {
    const out = new RangeSetBuilder<Decoration>()
    const { doc, selection } = view.state
    let end = 0
    for (const { from, to } of view.visibleRanges) {
      const start = Math.max(0, from - query.length)
      for (const i of findAll(doc.sliceString(start, Math.min(doc.length, to + query.length)), query, { caseSensitive })) {
        const at = start + i
        if (at < end) continue // overlapping matches would be drawn twice
        end = at + query.length
        out.add(at, end, selection.main.from === at && selection.main.to === end ? chosen : match)
      }
    }
    return out.finish()
  }
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet
    constructor(view: EditorView) { this.decorations = build(view) }
    update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged || u.selectionSet) this.decorations = build(u.view) }
  }, { decorations: (p) => p.decorations })
}

// ------------------------------------------------------------ word ages

/** How a word looks by how many versions ago it was written; null once it is plain ink. */
export function ageStep(shown: number, written: number): 1 | 2 | 3 | 4 | 5 | null {
  const ago = shown - written
  return ago < 1 ? 1 : ago < 4 ? 2 : ago < 16 ? 3 : ago < 64 ? 4 : ago < 256 ? 5 : null
}

export interface AgeSpan { from: number; to: number; line: number; step: number }

/** The coloured stretches of [from, to) in version `shown`. O(log n + stretches). */
export function ageSpans(h: History, shown: number, from: number, to: number): AgeSpan[] {
  const out: AgeSpan[] = []
  for (const s of h.blame(shown, from, to)) {
    const step = ageStep(shown, s.version)
    if (step === null) continue
    const line = h.lineOf(s.version)
    const last = out.at(-1)
    if (last && last.to === s.from && last.line === line && last.step === step) last.to = s.to
    else out.push({ from: s.from, to: s.to, line, step })
  }
  return out
}

/** A word, and the version that wrote the character pointed at. */
export interface Written { word: string; version: number }

/** How long the pointer must rest on a word, in ms, so that the words it passes on its way elsewhere don't count. */
const REST = 100

/** What the marks need from the editor: the engine, and the version on screen. */
export interface Source { readonly history: History; readonly shown: number }

/**
 * Colours words by age, and reports the word the pointer last rested on, or else the one at the
 * caret. It stays when the pointer leaves the text, so that its button can be reached.
 * `colour` gives a line's colour as a CSS value.
 */
export function ageMarks(source: Source, colour: (line: number) => string, on: (w: Written | null) => void): Extension {
  const cache = new Map<string, Decoration>()
  const build = (view: EditorView): DecorationSet => {
    const out = new RangeSetBuilder<Decoration>()
    const { history, shown } = source
    if (history.version(shown).rope.length !== view.state.doc.length) return Decoration.none
    const colours = new Map<number, string>()
    for (const { from, to } of view.visibleRanges) {
      for (const s of ageSpans(history, shown, from, to)) {
        let c = colours.get(s.line)
        if (c === undefined) colours.set(s.line, (c = colour(s.line)))
        const key = `${s.step} ${c}`
        let mark = cache.get(key)
        if (!mark) cache.set(key, (mark = Decoration.mark({ class: `age-${s.step}`, attributes: { style: `--age: ${c}` } })))
        out.add(s.from, s.to, mark)
      }
    }
    return out.finish()
  }
  const written = (view: EditorView, pos: number): Written | null => {
    const { state } = view
    const word = state.wordAt(pos)
    if (!word) return null
    const at = Math.min(pos, word.to - 1)
    return { word: state.sliceDoc(word.from, Math.min(word.to, word.from + 40)), version: source.history.version(source.shown).rope.originAt(at) }
  }
  /** The caret, or the end of the word before it if only spaces and punctuation lie between. */
  const beforeCaret = ({ state }: EditorView): number => {
    const { head } = state.selection.main
    if (state.wordAt(head)) return head
    const line = state.doc.lineAt(head)
    const start = Math.max(line.from, head - 40)
    return start + state.sliceDoc(start, head).replace(/[^\p{L}\p{M}\p{N}_]+$/u, '').length
  }
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet
    private shown = source.shown
    private last = ''
    private frame = 0
    private resting: ReturnType<typeof setTimeout> | undefined
    private pointer: { x: number; y: number } | null = null
    private readonly view: EditorView
    constructor(view: EditorView) {
      this.view = view
      this.decorations = build(view)
      this.later()
    }
    update(u: ViewUpdate) {
      const moved = this.shown !== source.shown
      // Writing and moving the caret take over from a mouse that only rests there.
      if (u.docChanged || u.selectionSet) this.point(null)
      if (u.docChanged || u.viewportChanged || moved) this.decorations = build(u.view)
      if (u.docChanged || u.selectionSet || moved) this.later()
      this.shown = source.shown
    }
    /** Null forgets the pointer at once. */
    point(p: { x: number; y: number } | null) {
      clearTimeout(this.resting)
      if (!p) this.pointer = null
      else this.resting = setTimeout(() => { this.pointer = p; this.later() }, REST)
    }
    /** The pointer went elsewhere before it came to rest. */
    leave() { clearTimeout(this.resting) }
    /** Once per frame, and never in the middle of an update. */
    later() {
      cancelAnimationFrame(this.frame)
      this.frame = requestAnimationFrame(() => {
        const { view, pointer } = this
        if (source.history.version(source.shown).rope.length !== view.state.doc.length) return
        const under = pointer && view.posAtCoords(pointer)
        const w = (under !== null ? written(view, under) : null) ?? written(view, beforeCaret(view))
        const key = w ? `${w.version} ${w.word}` : ''
        if (key === this.last) return
        this.last = key
        on(w)
      })
    }
    destroy() {
      cancelAnimationFrame(this.frame)
      clearTimeout(this.resting)
    }
  }, {
    decorations: (p) => p.decorations,
    eventHandlers: {
      mousemove(e) { if (e.buttons === 0) this.point({ x: e.clientX, y: e.clientY }) },
      mouseleave() { this.leave() },
    },
  })
}
