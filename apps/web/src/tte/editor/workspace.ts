/**
 * Joins the code editors to an open project. The project is the only source of truth: an
 * edit is recorded there before it is drawn, and whatever changes the project (undo, a file
 * action, later the timeline) is shown by sending each editor just the difference.
 */
import type { Project } from '@rootline/core'
import { Compartment, EditorState, type Extension, type StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { changesOf, jump, ours } from '../../editor/link.ts'
import { Settled } from '../../editor/settled.ts'
import type { ProjectSession } from '../engine/session.ts'
import { close, focus, type Layout, merge, open, parse, split, start, step } from './layout.ts'
import { languageOf } from './languages.ts'
import { setup } from './setup.ts'

export interface WorkspaceView {
  layout: Layout
  /** The files now, sorted by path. The same array until a name changes, so typing redraws no lists. */
  files: readonly { file: number; path: string }[]
  /** Goes up whenever files, names or the current entry may have changed. */
  revision: number
}

export interface Caret { line: number; column: number; selected: number; carets: number }

/** An editor state that is not on screen, and the version of the file it shows. */
interface Kept { state: EditorState; version: number; scroll?: StateEffect<unknown> }

interface Editor {
  view: EditorView
  file: number | null
  version: number
  kept: Map<number, Kept>
}

const access = new Compartment()
const wrapping = new Compartment()
const language = new Compartment()
const name = new Compartment()

/** Languages that have been loaded, by name. */
const loaded = new Map<string, Extension>()

/** The file to begin with: where a program usually starts, or else the first one. */
export function firstFile(p: Project): number | null {
  const files = p.files()
  return (files.find((f) => /(^|\/)(index|main|app)\.\w+$/i.test(f.path)) ?? files[0])?.file ?? null
}

export class Workspace {
  readonly session: ProjectSession
  private readonly editors: (Editor | undefined)[] = []
  private readonly listeners = new Set<() => void>()
  private readonly caretListeners = new Set<() => void>()
  private view: WorkspaceView = { layout: start, files: [], revision: 0 }
  /** The entry that `view.files` was read from. */
  private listed = -1
  private caret: Caret = { line: 1, column: 1, selected: 0, carets: 1 }
  private readonly settling = new Settled(() => this.editors[this.view.layout.focused]!.view)
  private composition = 0
  private wrap = false
  private ready = false
  private readonly key: string

  constructor(session: ProjectSession) {
    this.session = session
    this.key = `tte:open:${session.id}`
  }

  get project(): Project {
    return this.session.project
  }

  getView = () => this.view
  getCaret = () => this.caret
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  subscribeCaret = (fn: () => void) => {
    this.caretListeners.add(fn)
    return () => { this.caretListeners.delete(fn) }
  }

  // ------------------------------------------------------------ the page's side

  /** Call when the project has loaded, or was loaded anew after taking over from another tab. */
  attach(): void {
    this.ready = true
    let raw: string | null = null
    try {
      raw = localStorage.getItem(this.key)
    } catch { /* begins without the tabs of last time */ }
    const first = firstFile(this.project)
    const layout = parse(raw, new Set(this.project.files().map((f) => f.file))) ?? (first === null ? start : open(start, first))
    for (const e of this.editors) if (e) Object.assign(e, { file: null, kept: new Map() })
    this.listed = -1
    this.set(layout)
  }

  /** Puts an editor into a pane of the page. Returns how to take it out again. */
  mount(pane: number, parent: HTMLElement): () => void {
    const editor: Editor = { view: undefined as unknown as EditorView, file: null, version: 0, kept: new Map() }
    editor.view = new EditorView({
      parent,
      state: EditorState.create(),
      dispatchTransactions: (trs, view) => {
        const edits = trs.filter((tr) => tr.docChanged && !tr.annotation(ours))
        const { file } = editor
        for (const tr of file === null ? [] : edits) {
          this.project.edit(file!, changesOf(tr), tr.isUserEvent('input.type.compose') ? { composition: this.composition } : {})
          editor.version = this.versionOf(file!)!
        }
        view.update(trs)
        if (trs.some((tr) => tr.docChanged || tr.selection)) this.readCaret(pane)
        if (edits.length === 0 || file === null) return
        this.follow(editor, file, edits)
        this.changed()
      },
    })
    this.editors[pane] = editor
    this.sync()
    return () => {
      if (this.editors[pane] === editor) this.editors[pane] = undefined
      editor.view.destroy()
    }
  }

  stop(): void {
    this.settling.stop()
  }

  setWrap(wrap: boolean): void {
    this.wrap = wrap
    this.reconfigure()
  }

  /** After the session became writable or stopped being so. */
  reconfigure(): void {
    for (const e of this.editors) if (e?.file != null) e.view.dispatch({ effects: this.config(e.file) })
  }

  // ------------------------------------------------------------ tabs and panes

  open(file: number, pane?: number): void {
    this.set(open(this.view.layout, file, pane))
    this.focus()
  }

  close(file = this.active(), pane = this.view.layout.focused): void {
    if (file !== null) this.set(close(this.view.layout, pane, file))
  }

  split(): void {
    this.set(split(this.view.layout))
  }

  merge(): void {
    this.set(merge(this.view.layout))
  }

  step(by: 1 | -1): void {
    this.set(step(this.view.layout, by))
    this.focus()
  }

  active(): number | null {
    const { panes, focused } = this.view.layout
    return panes[focused]!.active
  }

  focus(): void {
    // A second pane is drawn after the layout changes.
    setTimeout(() => this.editors[this.view.layout.focused]?.view.focus(), 0)
  }

  /** Runs one of the editor's own commands, such as opening its find panel. */
  run(command: (view: EditorView) => boolean): void {
    const editor = this.editors[this.view.layout.focused]
    if (editor?.file != null) command(editor.view)
  }

  /** The selected text, if it is a short piece of one line. */
  selected(): string {
    const editor = this.editors[this.view.layout.focused]
    if (editor?.file == null) return ''
    const { from, to } = editor.view.state.selection.main
    const text = to - from <= 200 ? editor.view.state.sliceDoc(from, to) : ''
    return text.includes('\n') ? '' : text
  }

  /** Opens a file with part of it selected and in view. */
  goTo(file: number, from: number, to: number): void {
    this.open(file)
    const { view } = this.editors[this.view.layout.focused]!
    const { length } = view.state.doc
    const selection = { anchor: Math.min(from, length), head: Math.min(to, length) }
    view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.anchor, { y: 'center' }) })
  }

  // ------------------------------------------------------------ the project

  undo(): void {
    this.move(() => this.project.undo())
  }

  redo(): void {
    this.move(() => this.project.redo())
  }

  /** Runs a change to the files of the project, and shows what came of it. Throws what the change throws. */
  act<T>(change: (p: Project) => T): T {
    const before = this.project.head.id
    const result = change(this.project)
    if (this.project.head.id !== before) this.changed()
    this.sync()
    return result
  }

  create(path: string, text = ''): void {
    this.open(this.act((p) => p.create(path, text)))
  }

  remove(files: readonly number[]): void {
    this.act((p) => p.remove(files))
    let { layout } = this.view
    for (const file of files) for (let pane = layout.panes.length - 1; pane >= 0; pane--) layout = close(layout, pane, file)
    this.set(layout)
  }

  private move(act: () => unknown): void {
    if (!this.writable) return
    const go = () => {
      const before = this.project.head.id
      act()
      const after = this.project.head.id
      if (after === before) return
      // Show what changed, which can be in a file that is not open.
      const here = this.project.compare(before, after).filter((c) => c.after)
      if (here.length > 0 && !here.some((c) => c.file === this.active())) this.view = { ...this.view, layout: open(this.view.layout, here[0]!.file) }
      this.changed()
      this.sync()
      this.store()
    }
    if (this.editors[this.view.layout.focused]) this.settling.run(go)
    else go()
  }

  // ------------------------------------------------------------ keeping editors up to date

  private get writable(): boolean {
    return this.session.getView().phase === 'ready'
  }

  private versionOf(file: number): number | undefined {
    return this.project.head.tree.get(file)?.version
  }

  private set(layout: Layout): void {
    if (layout !== this.view.layout) {
      this.view = { ...this.view, layout }
      this.store()
    }
    this.sync()
    this.emit()
  }

  private store(): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.view.layout))
    } catch { /* the tabs are then not remembered */ }
  }

  private changed(): void {
    this.session.changed()
    this.emit()
  }

  private emit(): void {
    const p = this.project
    const { id } = p.head
    const same = this.listed !== -1 && (this.listed === id || p.compare(this.listed, id).every((c) => c.before?.path === c.after?.path))
    this.listed = id
    this.view = { ...this.view, files: same ? this.view.files : p.files().map(({ file, path }) => ({ file, path })), revision: this.view.revision + 1 }
    for (const fn of this.listeners) fn()
  }

  /** Shows in every pane the file it should show, as the project has it now. */
  private sync(): void {
    if (!this.ready) return
    this.view.layout.panes.forEach(({ active }, i) => {
      const editor = this.editors[i]
      if (!editor) return
      const version = active === null ? undefined : this.versionOf(active)
      if (version === undefined) return this.leave(editor)
      const file = active!
      if (editor.file !== file) {
        this.leave(editor)
        const kept = editor.kept.get(file)
        editor.kept.delete(file)
        editor.file = file
        editor.version = kept?.version ?? version
        editor.view.setState(kept?.state ?? this.state(file, version, i))
        editor.view.dispatch({ effects: [...this.config(file), ...(kept?.scroll ? [kept.scroll] : [])] })
        this.loadLanguage(file)
      }
      if (editor.version !== version) {
        editor.view.dispatch(jump(this.project.history(file), editor.version, version))
        editor.version = version
      }
      editor.view.dispatch({ effects: this.config(file) }) // it may have been renamed
      this.loadLanguage(file)
    })
    this.readCaret(this.view.layout.focused)
  }

  private leave(editor: Editor): void {
    if (editor.file === null) return
    editor.kept.set(editor.file, { state: editor.view.state, version: editor.version, scroll: editor.view.scrollSnapshot() })
    editor.file = null
    editor.view.setState(EditorState.create({ extensions: EditorState.readOnly.of(true) }))
  }

  /** The same edit in the other pane, or in a state it keeps, so both always show the same text. */
  private follow(from: Editor, file: number, edits: readonly { changes: import('@codemirror/state').ChangeSet }[]): void {
    for (const other of this.editors) {
      if (!other || other === from) continue
      const kept = other.kept.get(file)
      for (const { changes } of edits) {
        if (other.file === file) other.view.dispatch({ changes, annotations: ours.of(true) })
        else if (kept) kept.state = kept.state.update({ changes, annotations: ours.of(true) }).state
      }
      if (other.file === file) other.version = from.version
      else if (kept) kept.version = from.version
    }
  }

  private pathOf(file: number): string {
    return this.project.head.tree.get(file)?.path ?? ''
  }

  private config(file: number): StateEffect<unknown>[] {
    const path = this.pathOf(file)
    return [
      access.reconfigure(EditorState.readOnly.of(!this.writable)),
      wrapping.reconfigure(this.wrap ? EditorView.lineWrapping : []),
      language.reconfigure(loaded.get(languageOf(path).name) ?? []),
      name.reconfigure(EditorView.contentAttributes.of({ 'aria-label': `Code of ${path}` })),
    ]
  }

  private loadLanguage(file: number): void {
    const { name: which, load } = languageOf(this.pathOf(file))
    if (!load || loaded.has(which)) return
    load().then((extension) => {
      loaded.set(which, extension)
      for (const e of this.editors) if (e?.file != null) e.view.dispatch({ effects: this.config(e.file) })
    }).catch(() => { /* without colours until the next file of this kind is opened */ })
  }

  private state(file: number, version: number, pane: number): EditorState {
    return EditorState.create({
      doc: this.project.history(file).text(version),
      extensions: [
        setup,
        access.of([]), wrapping.of([]), language.of([]), name.of([]),
        EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        EditorView.domEventHandlers({
          compositionstart: () => { this.composition++ },
          focus: () => { if (this.view.layout.focused !== pane) this.set(focus(this.view.layout, pane)) },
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
    })
  }

  private readCaret(pane: number): void {
    if (pane !== this.view.layout.focused) return
    const editor = this.editors[pane]
    if (!editor || editor.file === null) return
    const { doc, selection } = editor.view.state
    const line = doc.lineAt(selection.main.head)
    const next: Caret = { line: line.number, column: selection.main.head - line.from + 1, selected: selection.ranges.reduce((n, r) => n + r.to - r.from, 0), carets: selection.ranges.length }
    if (JSON.stringify(next) === JSON.stringify(this.caret)) return
    this.caret = next
    for (const fn of this.caretListeners) fn()
  }
}
