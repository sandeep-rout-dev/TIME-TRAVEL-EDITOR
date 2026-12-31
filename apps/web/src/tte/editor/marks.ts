/** What a moment changed in a file, drawn over its code: added lines, and removed ones where they were. */
import { diff, lineDiff, type Project } from '@rootline/core'
import { type Extension, RangeSetBuilder, type Text } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view'

export interface Marks {
  /** Lines from..to, counted from 0, without the last. */
  added: [from: number, to: number][]
  removed: { before: number; text: string[] }[]
  plus: number
  minus: number
}

/** How `file` differs between entries `since` and `id`. */
export function marksOf(p: Project, file: number, since: number, id: number): Marks {
  const [a, b] = [p.version(since).tree.get(file), p.version(id).tree.get(file)]
  const lines = (version: number) => p.history(file).text(version).split('\n')
  if (!a || !b) {
    // The empty line after a final line break is not one that somebody wrote.
    const count = (version: number) => ((l) => l.length - (l.length > 1 && l.at(-1) === '' ? 1 : 0))(lines(version))
    const plus = b ? count(b.version) : 0
    return { added: b ? [[0, plus]] : [], removed: [], plus, minus: a ? count(a.version) : 0 }
  }
  const hunks = lineDiff(p.history(file), a.version, b.version)
  const old = hunks.some((h) => h.aTo > h.aFrom) ? lines(a.version) : []
  return {
    added: hunks.filter((h) => h.bTo > h.bFrom).map((h) => [h.bFrom, h.bTo]),
    removed: hunks.filter((h) => h.aTo > h.aFrom).map((h) => ({ before: h.bFrom, text: old.slice(h.aFrom, h.aTo) })),
    plus: hunks.reduce((n, h) => n + h.bTo - h.bFrom, 0),
    minus: hunks.reduce((n, h) => n + h.aTo - h.aFrom, 0),
  }
}

const SHOWN = 200

class Gone extends WidgetType {
  readonly text: string[]
  constructor(text: string[]) {
    super()
    this.text = text
  }

  override eq(other: Gone): boolean {
    return other.text.length === this.text.length && other.text.every((t, i) => t === this.text[i])
  }

  toDOM(): HTMLElement {
    const box = document.createElement('div')
    box.className = 'cm-gone'
    const label = document.createElement('span')
    label.className = 'sr-only'
    label.textContent = this.text.length === 1 ? 'Removed line: ' : `${this.text.length} removed lines: `
    box.append(label)
    for (const t of this.text.slice(0, SHOWN)) box.append(Object.assign(document.createElement('div'), { textContent: t || ' ' }))
    if (this.text.length > SHOWN) box.append(Object.assign(document.createElement('div'), { textContent: `and ${this.text.length - SHOWN} more` }))
    return box
  }

  override get estimatedHeight(): number {
    return Math.min(this.text.length, SHOWN + 1) * 22
  }
}

const fresh = Decoration.line({ class: 'cm-fresh' })

class Hand extends WidgetType {
  override eq(): boolean {
    return true
  }

  toDOM(): HTMLElement {
    const el = document.createElement('span')
    el.className = 'cm-hand'
    el.setAttribute('aria-hidden', 'true')
    return el
  }
}
const hand = Decoration.widget({ widget: new Hand(), side: 1 })

/** Where the caret was after an entry's edit of this file, or null if it did not edit it. */
export function handAt(p: Project, file: number, entry: number): number | null {
  const e = p.version(entry)
  const to = e.kind === 'edit' ? e.changes.find((c) => c.file === file)?.to : null
  const parent = to && p.history(file).parent(to.version)
  if (!to || parent === null || parent === undefined) return null
  return diff(p.history(file), parent, to.version).at(-1)?.bTo ?? null
}

/** `at`: where the caret was. */
export function drawn(doc: Text, { added, removed }: Marks, at: number | null = null): Extension {
  const all: { at: number; order: number; deco: Decoration }[] = []
  for (const { before, text } of removed) {
    const after = before >= doc.lines // removed from the very end
    all.push({ at: after ? doc.length : doc.line(before + 1).from, order: after ? 2 : 0, deco: Decoration.widget({ widget: new Gone(text), block: true, side: after ? 1 : -1 }) })
  }
  for (const [from, to] of added) for (let n = from; n < Math.min(to, doc.lines); n++) all.push({ at: doc.line(n + 1).from, order: 1, deco: fresh })
  const set = new RangeSetBuilder<Decoration>()
  for (const { at, deco } of all.sort((x, y) => x.at - y.at || x.order - y.order)) set.add(at, at, deco)
  const lines = EditorView.decorations.of(set.finish() as DecorationSet)
  return at === null ? lines : [lines, EditorView.decorations.of(Decoration.set(hand.range(Math.min(at, doc.length))))]
}
