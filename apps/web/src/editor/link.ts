/**
 * Joins CodeMirror to the history engine. The engine is the only source of truth: an edit in
 * the editor becomes a version, and showing a version sends the editor just the difference.
 */
import { diff, type History, type TextChange } from '@rootline/core'
import { Annotation, EditorState, type Extension, type Transaction, type TransactionSpec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

/** Marks transactions that show a version, so they are not recorded as edits. */
export const ours = Annotation.define<true>()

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
