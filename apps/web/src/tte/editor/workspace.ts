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
import { close, focus, type Layout, merge, open, parse, split, start, step } from './layout.ts'
import { languageOf } from './languages.ts'
import { type Layer, Layers } from './layers.ts'
import { drawn, handAt, marksOf } from './marks.ts'
import { setup } from './setup.ts'
import type { Span } from '../studio/lines.ts'
import type { Steps } from '../timeline/steps.ts'

/** What the editor needs to know about the project it shows. */
export interface WorkSession {
  readonly id: string
  readonly project: Project
  getView(): { phase: string }
  /** Call after every change to the project. */
  changed(): void
}

/** An earlier (or later) moment on screen, while the project stays where it is. */
export interface Viewing {
  entry: number
  /** What the marks compare it with; null when there is nothing before it. */
  since: number | null
  /** The file shown in the focused pane instead of its active tab. */
  file: number | null
  /** The user chose the file, so it stays; otherwise the view follows what changes. */
  pinned: boolean
}

export interface WorkspaceView {
  layout: Layout
  viewing: Viewing | null
  /** Files of the project as it is now that do not exist at the moment shown. */
  absent: readonly { file: number; path: string }[]
  /** The files at the moment shown, sorted by path. The same array until a name changes, so typing redraws no lists. */
  files: readonly { file: number; path: string }[]
  /** What is drawn over the code. */
  layer: Layer
  span: Span
  /** How many lines or blocks the layer marks. Null while it is worked out. */
  marked: number | null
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
  marked: boolean
  /** Which settings the state on screen has, so that they are only sent when they differ. */
  set: string
}

const access = new Compartment()
const wrapping = new Compartment()
const language = new Compartment()
const name = new Compartment()
const marking = new Compartment()
const layering = new Compartment()

/** Languages that have been loaded, by name. */
const loaded = new Map<string, Extension>()

/** The file to begin with: where a program usually starts, or else the first one. */
export function firstFile(p: Project): number | null {
  const files = p.files()
  return (files.find((f) => /(^|\/)(index|main|app)\.\w+$/i.test(f.path)) ?? files[0])?.file ?? null
}

export class Workspace {
  readonly session: WorkSession
  private readonly editors: (Editor | undefined)[] = []
  private readonly listeners = new Set<() => void>()
  private readonly caretListeners = new Set<() => void>()
  private view: WorkspaceView = { layout: start, viewing: null, absent: [], files: [], layer: 'none', span: 'all', marked: 0, revision: 0 }
  /** The entry that `view.files` was read from. */
  private listed = -1
  private caret: Caret = { line: 1, column: 1, selected: 0, carets: 1 }
  private readonly settling = new Settled(() => this.editors[this.view.layout.focused]!.view)
  /** Called when someone types into a moment that is only being looked at. */
  onRefused: (() => void) | null = null
  /** Called when a layer's button asks for a moment. */
  onLook: ((entry: number) => void) | null = null
  private readonly layers: Layers
  /** The entry that the layers were last asked to draw. */
  private drawnAt = -1
  /** Which entry first had each version of a file. */
  private firsts: { file: number; size: number; entries: Map<number, number> } | null = null
  /** Where the carets were when the present was left, to come back to. */
  private left: { head: number; spots: ({ file: number; selection: EditorState['selection']; scroll: StateEffect<unknown> } | null)[] } | null = null
  private composition = 0
  private wrap = false
  private ready = false
  /** Where the open tabs are remembered. Null: nowhere. */
  private readonly key: string | null

  constructor(session: WorkSession, { remember = true } = {}) {
    this.session = session
    this.key = remember ? `tte:open:${session.id}` : null
    this.layers = new Layers(this)
    this.layers.onDrawn = () => this.tell({ marked: this.layers.count })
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
      if (this.key) raw = localStorage.getItem(this.key)
    } catch { /* begins without the tabs of last time */ }
    const first = firstFile(this.project)
    const layout = parse(raw, new Set(this.project.files().map((f) => f.file))) ?? (first === null ? start : open(start, first))
    for (const e of this.editors) if (e) Object.assign(e, { file: null, kept: new Map() })
    this.listed = -1
    this.view = { ...this.view, viewing: null }
    this.set(layout)
  }

  /** Puts an editor into a pane of the page. Returns how to take it out again. */
  mount(pane: number, parent: HTMLElement): () => void {
    const editor: Editor = { view: undefined as unknown as EditorView, file: null, version: 0, kept: new Map(), marked: false, set: '' }
    editor.view = new EditorView({
      parent,
      state: EditorState.create({ extensions: [setup, EditorState.readOnly.of(true)] }),
      dispatchTransactions: (trs, view) => {
        const edits = trs.filter((tr) => tr.docChanged && !tr.annotation(ours))
        // The editors are read-only then; this is the second lock on the same door.
        if (edits.length > 0 && !this.writable) return
        const { file } = editor
        if (edits.length > 0 && file !== null) this.catchUp(editor, file)
        for (const tr of file === null ? [] : edits) {
          this.project.edit(file!, changesOf(tr), tr.isUserEvent('input.type.compose') ? { composition: this.composition } : {})
          editor.version = this.versionOf(file!)!
        }
        view.update(trs)
        if (trs.some((tr) => tr.docChanged || tr.selection)) this.readCaret(pane)
        if (edits.length === 0 || file === null) return
        // The project has the edit already, so it is saved whatever happens to the other editor.
        this.session.changed()
        this.follow(editor, file, edits)
        this.emit()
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
    this.layers.stop()
  }

  setWrap(wrap: boolean): void {
    this.wrap = wrap
    this.reconfigure()
  }

  /** After the session became writable or stopped being so. */
  reconfigure(): void {
    for (const e of this.editors) if (e?.file != null) this.configure(e, e.file)
  }

  // ------------------------------------------------------------ layers over the code

  setLayer(layer: Layer): void {
    this.layers.choose(layer)
    this.reconfigure()
    this.tell({ layer, marked: this.layers.busy ? null : 0 })
  }

  setSpan(span: Span): void {
    this.layers.setSpan(span)
    this.tell({ span })
  }

  /** The layers follow lines from point to point of the timeline. */
  setSteps(steps: Steps): void {
    this.layers.setSteps(steps)
  }

  onScreen(): { view: EditorView; file: number; version: number }[] {
    return this.editors.flatMap((e) => (e?.file != null ? [{ view: e.view, file: e.file, version: e.version }] : []))
  }

  look(entry: number): void {
    this.onLook?.(entry)
  }

  /** Puts deleted lines in again, as one change of its own. */
  bringBack(view: EditorView, at: number, text: string, after: boolean): void {
    if (!this.writable) return
    this.project.seal()
    const last = after && view.state.doc.length > 0
    const from = last ? view.state.doc.length : view.state.doc.lineAt(at).from
    view.dispatch({ changes: { from, insert: last ? `\n${text}` : `${text}\n` }, selection: { anchor: from + text.length + Number(last) }, scrollIntoView: true, userEvent: 'input' })
    this.project.seal()
    this.session.changed()
    this.layers.plan(0)
    view.focus()
  }

  /** The entry that wrote the character at the caret, and that character's word. Null where there is no text. */
  writtenAt(): { entry: number; word: string } | null {
    const editor = this.editors[this.view.layout.focused]
    if (editor?.file == null) return null
    const { doc, selection } = editor.view.state
    const h = this.project.history(editor.file)
    const { rope } = h.version(editor.version)
    if (doc.length === 0 || rope.length !== doc.length) return null
    // The word that the caret touches: the one after it, or else the one before.
    const { head } = selection.main
    const line = doc.lineAt(head)
    const near = [...line.text.matchAll(/[\p{L}\p{N}_$]+/gu)].find((m) => m.index <= head - line.from && m.index + m[0].length >= head - line.from)
    if (!near) return null
    const at = Math.min(line.from + near.index + near[0].length - 1, Math.max(line.from + near.index, head))
    const { size } = this.project
    if (this.firsts?.file !== editor.file || this.firsts.size !== size) this.firsts = { file: editor.file, size, entries: this.project.entriesByVersion(editor.file) }
    const entry = this.firsts.entries.get(rope.origins(at, at + 1)[0]!)
    return entry === undefined ? null : { entry, word: near[0] }
  }

  /** Tells the page something that changes neither files nor text. */
  private tell(change: Partial<WorkspaceView>): void {
    this.view = { ...this.view, ...change }
    for (const fn of this.listeners) fn()
  }

  // ------------------------------------------------------------ tabs and panes

  open(file: number, pane?: number): void {
    const { viewing, layout } = this.view
    if (viewing) {
      // Looking around in the past opens no new tabs, except by choosing one that is there.
      const tab = layout.panes[pane ?? layout.focused]!.tabs.includes(file)
      this.view = { ...this.view, viewing: { ...viewing, pinned: true, file: tab ? null : file } }
      if (!tab) return this.refresh()
    }
    this.set(open(layout, file, pane))
    this.focus()
  }

  /** Chooses a file without moving the caret into the editor. */
  pick(file: number): void {
    const { viewing, layout } = this.view
    if (viewing) {
      this.view = { ...this.view, viewing: { ...viewing, pinned: true, file: layout.panes[layout.focused]!.active === file ? null : file } }
      return this.refresh()
    }
    if (this.project.head.tree.get(file)) return this.set(open(layout, file))
    // A file that is gone is shown as it was at its last moment.
    for (let id = this.project.size - 1; id >= 0; id--) {
      if (!this.project.version(id).tree.get(file)) continue
      this.view = { ...this.view, viewing: { entry: id, since: null, file, pinned: true } }
      return this.refresh()
    }
  }

  // ------------------------------------------------------------ the past

  /** The entry on screen. */
  get shown(): number {
    return this.view.viewing?.entry ?? this.project.head.id
  }

  /** Shows a moment without going there. `since`: what its changes are measured against. `stay`: keep the file. */
  show(entry: number, since: number | null, stay = false): void {
    if (entry === this.project.head.id) return this.live()
    this.settling.run(() => {
      const old = this.view.viewing
      const e = this.project.version(entry)
      if (!old) {
        this.left = {
          head: this.project.head.id,
          spots: this.editors.map((x) => (x?.file != null ? { file: x.file, selection: x.view.state.selection, scroll: x.view.scrollSnapshot() } : null)),
        }
      }
      const pinned = old?.pinned ?? false
      let file = old?.file ?? null
      if (stay) {
        const here = this.fileIn(this.view.layout.focused)
        file = here === this.active() ? null : here
      } else if (!pinned) {
        const changed = (since === null ? e.changes : this.project.compare(since, entry).map((c) => ({ file: c.file, to: c.after }))).filter((c) => c.to)
        const now = file ?? this.active()
        if (changed.length > 0 && !changed.some((c) => c.file === now)) file = changed[0]!.file
        if (file === this.active()) file = null
      }
      this.view = { ...this.view, viewing: { entry, since, file, pinned } }
      this.refresh()
    })
  }

  /** Back to where work goes on. The tabs are as they were. */
  live(): void {
    if (!this.view.viewing) return
    this.view = { ...this.view, viewing: null }
    this.refresh()
    const { left } = this
    this.left = null
    if (left?.head !== this.project.head.id) return
    left.spots.forEach((spot, i) => {
      const editor = this.editors[i]
      if (spot && editor?.file === spot.file && spot.selection.main.to <= editor.view.state.doc.length) editor.view.dispatch({ selection: spot.selection, effects: spot.scroll })
    })
  }

  /** Makes another moment the one where work goes on. Editing there starts a branch. */
  goLive(entry: number): void {
    this.settling.run(() => {
      const file = this.view.viewing?.file ?? null
      this.view = { ...this.view, viewing: null }
      if (entry !== this.project.head.id) {
        this.project.checkout(entry)
        this.session.changed()
      }
      this.settle(file)
    })
  }

  /** Brings the project, or some of its files, back to how it was, as a new step. */
  restore(entry: number, files?: readonly number[]): void {
    const file = this.view.viewing?.file ?? null
    this.view = { ...this.view, viewing: null }
    this.act((p) => p.restore(entry, files))
    this.settle(file)
  }

  /** After the present has changed: what was on screen stays there, and a pane whose file is gone shows one that is there. */
  private settle(seen: number | null): void {
    let { layout } = this.view
    const { tree } = this.project.head
    if (seen !== null && tree.get(seen)) layout = open(layout, seen)
    const first = firstFile(this.project)
    layout.panes.forEach(({ tabs, active }, i) => {
      if (active === null || tree.get(active) || first === null) return
      const { focused } = layout
      layout = focus(open(layout, tabs.findLast((t) => tree.get(t)) ?? first, i), focused)
    })
    this.set(layout)
  }

  /** The file a pane shows. */
  fileIn(pane: number): number | null {
    const { layout, viewing } = this.view
    return (pane === layout.focused ? viewing?.file : null) ?? layout.panes[pane]?.active ?? null
  }

  private refresh(): void {
    this.sync()
    this.emit()
  }

  /** Makes a pane the one in use, also when it has nothing to type into. */
  use(pane: number): void {
    if (this.view.layout.focused !== pane) this.set(focus(this.view.layout, pane))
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
    // At once, so that no key is lost. And again after drawing: the pane may be new or hidden still.
    // But not from a field that was opened in between, or its letters would end up in the code.
    const take = () => { this.editors[this.view.layout.focused]?.view.focus() }
    take()
    const was = document.activeElement
    setTimeout(() => {
      const now = document.activeElement
      if (now === was || !now || now === document.body) take()
    }, 0)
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
    if (this.fileIn(this.view.layout.focused) !== file) this.open(file)
    const { view } = this.editors[this.view.layout.focused]!
    const { length } = view.state.doc
    const selection = { anchor: Math.min(from, length), head: Math.min(to, length) }
    view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.anchor, { y: 'center' }) })
  }

  /** Says that a key had no effect, because the past is on screen. */
  refuse(): void {
    if (this.view.viewing) this.onRefused?.()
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

  /** Whether edits are taken: this window holds the project, and the present is on screen. */
  get writable(): boolean {
    return this.session.getView().phase === 'ready' && this.view.viewing === null
  }

  private versionOf(file: number): number | undefined {
    return this.project.version(this.shown).tree.get(file)?.version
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
      if (this.key) localStorage.setItem(this.key, JSON.stringify(this.view.layout))
    } catch { /* the tabs are then not remembered */ }
  }

  private changed(): void {
    this.session.changed()
    this.emit()
  }

  private emit(): void {
    const p = this.project
    const id = this.shown
    const same = this.listed !== -1 && (this.listed === id || p.compare(this.listed, id).every((c) => c.before?.path === c.after?.path))
    this.listed = id
    this.view = { ...this.view, files: same ? this.view.files : p.files(id).map(({ file, path }) => ({ file, path })), absent: this.absentAt(id, same), revision: this.view.revision + 1 }
    if (this.view.layer !== 'none') {
      this.layers.plan(this.drawnAt === id ? 400 : 60)
      this.drawnAt = id
      this.view.marked = this.layers.busy ? null : this.view.marked
    }
    for (const fn of this.listeners) fn()
  }

  private absentAt(id: number, same: boolean): WorkspaceView['absent'] {
    if (id === this.project.head.id) return this.view.absent.length === 0 ? this.view.absent : []
    if (same && this.view.viewing && this.view.absent.length > 0) return this.view.absent
    return this.project.compare(id, this.project.head.id).filter((c) => !c.before && c.after).map((c) => ({ file: c.file, path: c.after!.path }))
  }

  /** Shows in every pane the file it should show, as it is at the moment shown. */
  private sync(): void {
    if (!this.ready) return
    this.view.layout.panes.forEach((_, i) => {
      const editor = this.editors[i]
      if (!editor) return
      const active = this.fileIn(i)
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
        editor.set = kept ? '' : this.setting(file)
        if (kept?.scroll) editor.view.dispatch({ effects: kept.scroll })
      }
      if (editor.version !== version) {
        // The marks belong to the old text, so they go together with it.
        editor.view.dispatch({ ...jump(this.project.history(file), editor.version, version), effects: marking.reconfigure([]) })
        editor.marked = false
        editor.version = version
      }
      this.configure(editor, file) // it may have been renamed
      this.mark(editor, file)
      this.loadLanguage(file)
    })
    this.readCaret(this.view.layout.focused)
  }

  /** Draws what the shown moment changed, and brings the first change into view. */
  private mark(editor: Editor, file: number): void {
    const { viewing } = this.view
    if (!viewing || viewing.since === null) {
      if (editor.marked) editor.view.dispatch({ effects: marking.reconfigure([]) })
      editor.marked = false
      return
    }
    const marks = marksOf(this.project, file, viewing.since, viewing.entry)
    const { doc } = editor.view.state
    const first = Math.min(marks.added[0]?.[0] ?? Infinity, marks.removed[0]?.before ?? Infinity)
    editor.view.dispatch({ effects: [
      marking.reconfigure(drawn(doc, marks, handAt(this.project, file, viewing.entry))),
      ...(first === Infinity ? [] : [EditorView.scrollIntoView(doc.line(Math.min(doc.lines, first + 1)).from, { y: 'nearest', yMargin: 80 })]),
    ] })
    editor.marked = true
  }

  private leave(editor: Editor): void {
    if (editor.file === null) return
    if (editor.marked) editor.view.dispatch({ effects: marking.reconfigure([]) })
    editor.marked = false
    this.layers.wipe(editor.view)
    // Files that are only passing by, while the past is on screen, leave nothing behind.
    if (!this.view.viewing || this.view.layout.panes.some((p) => p.tabs.includes(editor.file!))) editor.kept.set(editor.file, { state: editor.view.state, version: editor.version, scroll: editor.view.scrollSnapshot() })
    editor.file = null
    // With everything a file has: timers of the editor may still look for their part of the state.
    editor.view.setState(EditorState.create({ extensions: [setup, EditorState.readOnly.of(true)] }))
  }

  /**
   * Before an edit: what the other pane keeps of this file must show the version that the edit
   * is made on. It is not brought up to date while it is out of sight, for example by an undo.
   */
  private catchUp(from: Editor, file: number): void {
    for (const other of this.editors) {
      const kept = other && other !== from ? other.kept.get(file) : undefined
      if (!kept || kept.version === from.version) continue
      kept.state = kept.state.update(jump(this.project.history(file), kept.version, from.version)).state
      kept.version = from.version
      delete kept.scroll // it belongs to the older text
    }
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
    return this.project.version(this.shown).tree.get(file)?.path ?? ''
  }

  /** Everything that `config` depends on. */
  private setting(file: number): string {
    const path = this.pathOf(file)
    return `${this.writable} ${this.wrap} ${this.layers.layer} ${loaded.has(languageOf(path).name)} ${path}`
  }

  private config(file: number): [Compartment, Extension][] {
    const path = this.pathOf(file)
    return [
      [access, [EditorState.readOnly.of(!this.writable), EditorView.editable.of(this.writable)]],
      [wrapping, this.wrap ? EditorView.lineWrapping : []],
      [language, loaded.get(languageOf(path).name) ?? []],
      [layering, this.layers.extension],
      [name, EditorView.contentAttributes.of({ 'aria-label': `Code of ${path}` })],
    ]
  }

  private configure(editor: Editor, file: number): void {
    const next = this.setting(file)
    if (editor.set === next) return
    editor.set = next
    editor.view.dispatch({ effects: this.config(file).map(([part, value]) => part.reconfigure(value)) })
  }

  private loadLanguage(file: number): void {
    const { name: which, load } = languageOf(this.pathOf(file))
    if (!load || loaded.has(which)) return
    load().then((extension) => {
      loaded.set(which, extension)
      for (const e of this.editors) if (e?.file != null) this.configure(e, e.file)
    }).catch(() => { /* without colours until the next file of this kind is opened */ })
  }

  private state(file: number, version: number, pane: number): EditorState {
    return EditorState.create({
      doc: this.project.history(file).text(version),
      extensions: [
        setup,
        ...this.config(file).map(([part, value]) => part.of(value)), marking.of([]), this.layers.base,
        EditorView.contentAttributes.of({ tabindex: '0', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        EditorView.domEventHandlers({
          compositionstart: () => { this.composition++ },
          keydown: (e) => {
            // Writing into the past must be a choice, so it is refused with a word about how.
            if (this.view.viewing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace')) this.onRefused?.()
          },
          focus: () => this.use(pane),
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
