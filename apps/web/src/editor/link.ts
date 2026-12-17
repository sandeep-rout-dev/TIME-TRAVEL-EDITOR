/**
 * Joins CodeMirror to the history engine. The engine is the only source of truth: an edit in
 * the editor becomes a version, and showing a version sends the editor just the difference.
 */
import { diff, type History, type TextChange } from '@rootline/core'
import { standardKeymap } from '@codemirror/commands'
import { Annotation, Compartment, EditorState, type Extension, type Transaction, type TransactionSpec } from '@codemirror/state'
import { dropCursor, EditorView, keymap, placeholder } from '@codemirror/view'
import type { EditorSession } from '../engine/memory.ts'

/** Marks transactions that show a version, so they are not recorded as edits. */
const ours = Annotation.define<true>()

/** With "\n" as the only line end, CodeMirror's offsets equal the engine's. */
export const textBase: Extension = [
  EditorState.lineSeparator.of('\n'),
  EditorState.allowMultipleSelections.of(true),
  EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?/g, '\n')),
]

export function changesOf(tr: Transaction): TextChange[] {
  const out: TextChange[] = []
  tr.changes.iterChanges((from, to, _f, _t, inserted) => { out.push({ from, to, text: inserted.toString() }) })
  return out
}

/** Records an edit made while version `shown` was on screen. Returns the version now shown. */
export function absorb(h: History, shown: number, tr: Transaction, composition?: number): number {
  const changes = changesOf(tr)
  if (changes.length === 0) return shown
  if (h.head.id !== shown) h.checkout(shown)
  return h.apply(changes, composition === undefined ? {} : { composition }).id
}

/** What turns the text of version `from` into that of `to`, with the caret after the last change. */
export function jump(h: History, from: number, to: number): TransactionSpec {
  const rope = h.version(to).rope
  const changes = diff(h, from, to)
  const last = changes.at(-1)
  return {
    changes: changes.map((c) => ({ from: c.aFrom, to: c.aTo, insert: rope.slice(c.bFrom, c.bTo) })),
    ...(last && { selection: { anchor: last.bTo }, scrollIntoView: true }),
    annotations: ours.of(true),
  }
}

export class EditorLink {
  /** The version on screen. Differs from the head only during a preview. */
  shown = 0
  readonly view: EditorView
  private readonly session: EditorSession
  private readonly onShown: (id: number) => void
  private readonly access = new Compartment()
  private readonly marks = new Compartment()
  private composition = 0
  private gone = false
  /** What to do once the word being composed is finished. Only the newest request counts. */
  private pending: (() => void) | null = null

  constructor(parent: HTMLElement, session: EditorSession, on: { shown(id: number): void }) {
    this.session = session
    this.onShown = on.shown
    this.view = new EditorView({
      parent,
      // Edits are recorded before they are drawn, so whatever draws over the text sees the right version.
      dispatchTransactions: (trs, view) => {
        let edited = false
        for (const tr of trs) {
          if (!tr.docChanged || tr.annotation(ours)) continue
          this.shown = absorb(this.history, this.shown, tr, tr.isUserEvent('input.type.compose') ? this.composition : undefined)
          edited = true
        }
        view.update(trs)
        if (!edited) return
        this.session.changed()
        this.onShown(this.shown)
      },
      state: EditorState.create({
        doc: session.getView().previewText,
        extensions: [
          textBase,
          this.access.of(EditorState.readOnly.of(true)),
          this.marks.of([]),
          keymap.of(standardKeymap),
          EditorView.lineWrapping,
          dropCursor(),
          placeholder(() => Object.assign(document.createElement('span'), { textContent: this.session.getView().phase === 'ready' ? 'Start writing' : '' })),
          EditorView.contentAttributes.of({ spellcheck: 'true', tabindex: '0', 'aria-label': 'Document text' }),
          EditorView.domEventHandlers({
            compositionstart: () => { this.composition++ },
            // The browser's own undo (its menu, or shaking a phone) must go through our history.
            beforeinput: (e) => {
              if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return false
              e.preventDefault()
              if (e.inputType === 'historyUndo') this.undo()
              else this.redo()
              return true
            },
          }),
        ],
      }),
    })
  }

  get history(): History {
    return this.session.history
  }

  /** Shows the current text, read-only, while the history is still loading. */
  attachText(text: string): void {
    this.replaceAll(text, true)
  }

  /** Call when the session's history has loaded, or has been replaced. */
  attach(): void {
    this.shown = this.history.head.id
    this.replaceAll(this.history.text(), this.session.getView().phase !== 'ready')
    this.onShown(this.shown)
  }

  private replaceAll(text: string, readOnly: boolean): void {
    const { view } = this
    view.dispatch({
      ...(view.state.doc.toString() !== text && { changes: { from: 0, to: view.state.doc.length, insert: text } }),
      effects: this.access.reconfigure(EditorState.readOnly.of(readOnly)),
      annotations: ours.of(true),
    })
  }

  /** Shows a version without making it current. */
  preview(id: number): void {
    this.settled(() => this.show(id))
  }

  /** Makes a version current. The next edit continues from it. */
  land(id: number): void {
    this.settled(() => {
      if (this.history.head.id !== id) {
        this.history.checkout(id)
        this.session.changed()
      }
      this.show(id)
    })
  }

  /** Makes a version current with part of its text selected and in view. */
  goTo(id: number, from: number, to: number): void {
    this.land(id)
    this.settled(() => {
      if (this.shown !== id) return
      const { length } = this.view.state.doc
      const selection = { anchor: Math.min(from, length), head: Math.min(to, length) }
      this.view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.anchor, { y: 'center' }) })
    })
  }

  /** What is drawn over the text: search matches, word ages. */
  setMarks(marks: Extension): void {
    this.view.dispatch({ effects: this.marks.reconfigure(marks) })
  }

  /** The selected text, if it is a short piece of one line. */
  selected(): string {
    const { from, to } = this.view.state.selection.main
    const text = to - from <= 200 ? this.view.state.sliceDoc(from, to) : ''
    return text.includes('\n') ? '' : text
  }

  cancelPreview(): void {
    this.settled(() => this.show(this.history.head.id))
  }

  undo(): void {
    this.settled(() => this.step(() => this.history.undo().id))
  }

  redo(): void {
    this.settled(() => this.step(() => this.history.redo().id))
  }

  focus(): void {
    this.view.focus()
  }

  destroy(): void {
    this.pending = null
    this.gone = true
    this.view.destroy()
  }

  private step(move: () => number): void {
    if (this.view.state.readOnly) return
    const before = this.history.head.id
    if (move() !== before) this.session.changed()
    this.show(this.history.head.id)
  }

  private show(id: number): void {
    if (id === this.shown) return
    const spec = jump(this.history, this.shown, id)
    this.shown = id
    this.view.dispatch(spec)
    this.onShown(id)
  }

  /**
   * Runs `act` now, or just after a word being composed has been finished: changing the text
   * under an input method would lose or double the word.
   */
  private settled(act: () => void): void {
    const { view } = this
    if (this.gone) return
    if (this.pending) {
      this.pending = act
      return
    }
    if (!view.composing && !view.compositionStarted) return act()
    this.pending = act
    const run = () => {
      const newest = this.pending
      this.pending = null
      newest?.()
    }
    // CodeMirror reads the final text shortly after the event.
    view.contentDOM.addEventListener('compositionend', () => setTimeout(run, 80), { once: true })
    setTimeout(run, 500)
    view.contentDOM.blur() // asks the input method to finish
  }
}

