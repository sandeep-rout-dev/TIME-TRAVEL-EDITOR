/** What can be drawn over the text. Only the part on screen is ever looked at. */
import { findAll } from '@rootline/core'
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
