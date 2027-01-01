/**
 * One history for a whole project of files.
 *
 * Each file has a number that never changes and its own `History`. An entry of the project
 * is one moment: it knows the path and the version of every file, so opening any entry
 * brings the whole project back. Going back and editing starts a branch, as in one text.
 *
 * At most one version is open anywhere: the one the head entry made by typing. Anything else
 * that happens to the project closes it first, so an entry that is not the head never changes.
 */
import { MOST_RUNS, readRun, type Run } from './runs.ts'
import { type GraphVersion, VersionGraph } from './graph.ts'
import { type ApplyOptions, type CoalesceOptions, History, type HistoryOptions, type TextChange } from './history.ts'
import { freePath, type FileMerge, planProjectMerge, type ProjectMergePlan, type FileChoice } from './project-merge.ts'
import type { Resolution } from './merge.ts'
import type { Rope } from './rope.ts'
import { type FileState, FileTree } from './tree.ts'

export const ENTRY_KINDS = ['start', 'edit', 'create', 'rename', 'move', 'delete', 'restore', 'merge'] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]

/** A file as it is after an entry; `null` when the entry took it away. */
export interface FileChange {
  readonly file: number
  readonly to: FileState | null
}

export interface Entry extends GraphVersion {
  readonly kind: EntryKind
  /** What this entry changed, compared with its first parent. */
  readonly changes: readonly FileChange[]
  readonly tree: FileTree
}

export interface ProjectFile extends FileState {
  readonly file: number
}

export interface FileComparison {
  file: number
  before: FileState | null
  after: FileState | null
}

export type ProjectOptions = HistoryOptions

/** How a file is written outside of here. Inside, every line ends with "\n". */
export interface FileForm {
  /** Lines end with "\r\n". */
  readonly crlf?: true
  /** It starts with a byte-order mark. */
  readonly bom?: true
}

/** Forward slashes, no empty parts, one form for accented letters. */
export function tidyPath(path: string): string {
  const parts = path.normalize('NFC').split(/[/\\]/).map((p) => p.trim()).filter(Boolean)
  if (parts.length === 0) throw new RangeError('a file needs a name')
  if (parts.some((p) => p === '.' || p === '..' || /[\0-\x1f\x7f]/.test(p))) throw new RangeError('a path cannot contain "." or ".." parts or control characters')
  return parts.join('/')
}

export class Project extends VersionGraph<Entry> {
  private readonly histories: History[] = []
  private readonly forms = new Map<number, FileForm>()
  private recorded: readonly Run[] = []
  private readonly options: ProjectOptions
  private coalesce: CoalesceOptions
  private readonly now: () => number
  /** The file with the open version: the one the head entry edited. */
  private openFile: number | null = null

  constructor(files: readonly (readonly [path: string, text: string])[] = [], options: ProjectOptions = {}) {
    super()
    this.options = options
    this.coalesce = options.coalesce ?? {}
    this.now = options.now ?? Date.now
    this.commit('start', files.map(([path, text]) => this.newFile(path, text)))
  }

  /** Rebuilds a project from parts the loader has checked. Entries are in id order, all closed. */
  static restore(histories: readonly History[], entries: readonly Omit<Entry, 'tree' | 'depth' | 'sealed'>[], head: number, options: ProjectOptions = {}): Project {
    const p = new Project([], options)
    p.clear()
    for (const h of histories) {
      h.configure(p.coalesce)
      p.histories.push(h)
    }
    for (const e of entries) p.add({ ...e, sealed: true, depth: p.depthAfter(e.parents), tree: p.treeAfter(e.parents, e.changes) })
    p.headId = head
    return p
  }

  /** A single text as a project with one file, one entry per version. */
  static fromHistory(history: History, path: string, options: ProjectOptions = {}): Project {
    history.seal()
    const name = tidyPath(path)
    const entries = Array.from({ length: history.size }, (_, id): Omit<Entry, 'tree' | 'depth' | 'sealed'> => {
      const { parents, createdAt, updatedAt, label } = history.version(id)
      const kind = id === 0 ? 'start' : parents.length > 1 ? 'merge' : 'edit'
      const e = { id, parents, createdAt, updatedAt, kind, changes: [{ file: 0, to: { path: name, version: id } }] } as const
      return label === undefined ? e : { ...e, label }
    })
    const p = Project.restore([history], entries, history.head.id, options)
    for (const [line, given] of history.lineNames) p.nameLine(line, given)
    return p
  }

  /** Changes how keystrokes are grouped from now on, in every file. */
  configure(coalesce: CoalesceOptions): void {
    this.coalesce = { ...this.coalesce, ...coalesce }
    for (const h of this.histories) h.configure(coalesce)
  }

  // ------------------------------------------------------------ reading

  /** How many files the project ever had. Their numbers are 0 up to this. */
  get fileCount(): number {
    return this.histories.length
  }

  history(file: number): History {
    const h = this.histories[file]
    if (!h) throw new RangeError(`no file ${file}`)
    return h
  }

  /** A trait of the file and not of a moment, so it has no history. */
  form(file: number): FileForm {
    return this.forms.get(file) ?? {}
  }

  setForm(file: number, { crlf, bom }: FileForm): void {
    this.history(file)
    if (crlf || bom) this.forms.set(file, { ...(crlf && { crlf }), ...(bom && { bom }) })
    else this.forms.delete(file)
  }

  /** The files that are not written plainly. */
  get fileForms(): ReadonlyMap<number, FileForm> {
    return this.forms
  }

  /** The newest runs of the project's code, oldest first. */
  get runs(): readonly Run[] {
    return this.recorded
  }

  /** Records a run. Its entry is closed, so that it stays what was run. */
  addRun(run: Run): void {
    const known = readRun(run, this.size, this.fileCount)
    if (!known) throw new RangeError('this run does not belong to the project')
    if (run.entry === this.headId) this.seal()
    this.recorded = [...this.recorded, known].slice(-MOST_RUNS)
  }

  /** The files of an entry, sorted by path. */
  files(id = this.headId): ProjectFile[] {
    return [...this.version(id).tree.entries()].map(([file, s]) => ({ file, ...s }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  }

  rope(file: number, id = this.headId): Rope {
    return this.history(file).version(this.stateOf(file, id).version).rope
  }

  text(file: number, id = this.headId): string {
    return this.rope(file, id).toString()
  }

  /** The file at a path, or null. O(files). */
  find(path: string, id = this.headId): number | null {
    const want = tidyPath(path)
    for (const [file, s] of this.version(id).tree.entries()) if (s.path === want) return file
    return null
  }

  /** The files that differ between two entries. Only looks at what they do not share. */
  compare(before: number, after: number): FileComparison[] {
    const a = this.version(before).tree
    const b = this.version(after).tree
    return a.changed(b).map((file) => ({ file, before: a.get(file) ?? null, after: b.get(file) ?? null }))
  }

  /** The first entry that has each version of a file. */
  entriesByVersion(file: number): Map<number, number> {
    this.history(file)
    const out = new Map<number, number>()
    for (const e of this.versions) for (const c of e.changes) if (c.file === file && c.to && !out.has(c.to.version)) out.set(c.to.version, e.id)
    return out
  }

  private stateOf(file: number, id: number): FileState {
    this.history(file)
    const s = this.version(id).tree.get(file)
    if (!s) throw new RangeError(`file ${file} is not in entry ${id}`)
    return s
  }

  // ------------------------------------------------------------ changing

  /** Everything one user action changed in one file. See `History.apply`. */
  edit(file: number, changes: readonly TextChange[], options: ApplyOptions = {}): Entry {
    const { path, version } = this.stateOf(file, this.headId)
    const h = this.history(file)
    if (this.openFile !== file) this.seal()
    if (h.head.id !== version) h.checkout(version)
    const before = h.head
    const v = h.apply(changes, options)
    if (v === before) return this.head
    if (v.id === before.id) this.update(this.headId, { updatedAt: v.updatedAt, sealed: v.sealed })
    else {
      if (!this.head.sealed) this.update(this.headId, { sealed: true })
      this.push('edit', [{ file, to: { path, version: v.id } }], v.sealed, v.createdAt)
    }
    this.openFile = v.sealed ? null : file
    return this.head
  }

  /** Returns the new file's number. */
  create(path: string, text = ''): number {
    return this.createMany([[path, text]])[0]!
  }

  /** Adds several files as one entry, for example when importing a folder. */
  createMany(files: readonly (readonly [path: string, text: string])[]): number[] {
    const first = this.histories.length
    try {
      const changes = files.map(([path, text]) => this.newFile(path, text))
      this.commit('create', changes)
      return changes.map((c) => c.file)
    } catch (e) {
      this.histories.length = first
      throw e
    }
  }

  rename(file: number, path: string): Entry {
    return this.commit('rename', [{ file, to: { path: tidyPath(path), version: this.stateOf(file, this.headId).version } }])
  }

  moveFolder(from: string, to: string): Entry {
    const [a, b] = [`${tidyPath(from)}/`, `${tidyPath(to)}/`]
    const inside = this.files().filter((f) => f.path.startsWith(a))
    if (inside.length === 0) throw new RangeError(`no folder ${tidyPath(from)}`)
    return this.commit('move', inside.map(({ file, path, version }) => ({ file, to: { path: b + path.slice(a.length), version } })))
  }

  remove(files: readonly number[]): Entry {
    for (const file of files) this.stateOf(file, this.headId)
    return this.commit('delete', files.map((file) => ({ file, to: null })))
  }

  /**
   * Brings the project, or only some of its files, back to how it was at entry `id`, as a new
   * entry. It points at the old versions, so no text is copied and later work stays in the past.
   */
  restore(id: number, files?: readonly number[]): Entry {
    const then = this.version(id).tree
    const wanted = files ?? this.head.tree.changed(then)
    for (const file of wanted) this.history(file)
    return this.commit('restore', wanted.map((file) => ({ file, to: then.get(file) ?? null })))
  }

  /** What merging `theirs` into the current state would do, and what it needs to be told. */
  planMerge(theirs: number): ProjectMergePlan {
    if (this.contains(this.headId, theirs)) throw new RangeError('this branch is already part of the current one')
    this.seal()
    return planProjectMerge(this, this.headId, theirs)
  }

  /** Carries out a plan. Every open question in it needs a choice. */
  merge(plan: ProjectMergePlan, choices: ReadonlyMap<number, FileChoice> = new Map()): Entry {
    if (plan.ours !== this.headId) throw new RangeError('the project has changed since this merge was planned')
    this.seal()
    const missing = plan.files.reduce((n, f) => n + openQuestions(f, choices.get(f.file)), 0)
    if (missing > 0) throw new RangeError(`${missing} choice${missing === 1 ? ' is' : 's are'} still to be made`)
    const ours = this.version(plan.ours).tree
    const named = this.lineName(this.lineOf(plan.theirs))
    const arriving: FileChange[] = []
    let tree = ours
    for (const f of plan.files) {
      const to = this.settle(f, choices.get(f.file) ?? {})
      // Files that come in under a path of their own wait until every other path is known.
      if (to && to.path !== ours.get(f.file)?.path) arriving.push({ file: f.file, to })
      tree = tree.set(f.file, to && to.path !== ours.get(f.file)?.path ? null : to)
    }
    for (const { file, to } of arriving) {
      const twin = [...tree.entries()].find(([, s]) => s.path === to!.path)
      if (twin && !ours.get(file) && this.text(twin[0], plan.ours) === this.history(file).text(to!.version)) continue // the same file, made twice
      const path = freePath(to!.path, [...tree.entries()].map(([, s]) => s.path), named)
      tree = tree.set(file, { path, version: to!.version })
    }
    const changes = ours.changed(tree).map((file) => ({ file, to: tree.get(file) ?? null }))
    this.push('merge', changes, true, this.now(), [plan.ours, plan.theirs])
    return this.head
  }

  private settle(f: FileMerge, choice: FileChoice): FileState | null {
    if (f.presence) return choice.presence === 'theirs' ? f.theirs : f.ours
    if (!f.theirs || !f.ours) return f.theirs
    const path = f.name ? f.name[choice.name!] : f.path!
    const version = f.text ? this.history(f.file).mergeAs(f.text, (choice.text ?? []) as Resolution[]).id : f.version!
    return { path, version }
  }

  seal(): void {
    if (this.openFile !== null) this.histories[this.openFile]!.seal()
    this.openFile = null
    if (!this.head.sealed) this.update(this.headId, { sealed: true })
  }

  // ------------------------------------------------------------ internals

  private newFile(path: string, text: string): FileChange {
    const file = this.histories.length
    const name = tidyPath(path)
    this.histories.push(new History(text, { ...this.options, coalesce: this.coalesce, now: this.now }))
    return { file, to: { path: name, version: 0 } }
  }

  private commit(kind: EntryKind, asked: readonly FileChange[]): Entry {
    const start = this.size === 0
    const tree = start ? FileTree.empty : this.head.tree
    const changes = asked.filter(({ file, to }) => {
      const s = tree.get(file)
      return s?.path !== to?.path || s?.version !== to?.version
    })
    if (changes.length === 0 && !start) return this.head
    checkPaths(changes, applied(tree, changes))
    if (!start) this.seal()
    this.push(kind, changes, true, this.now())
    return this.head
  }

  private push(kind: EntryKind, changes: readonly FileChange[], sealed: boolean, time: number, parents: readonly number[] = this.size === 0 ? [] : [this.headId]): void {
    const id = this.size
    this.add({ id, parents, createdAt: time, updatedAt: time, kind, changes, sealed, depth: this.depthAfter(parents), tree: this.treeAfter(parents, changes) })
    this.headId = id
  }

  private depthAfter([parent]: readonly number[]): number {
    return parent === undefined ? 0 : this.version(parent).depth + 1
  }

  private treeAfter([parent]: readonly number[], changes: readonly FileChange[]): FileTree {
    return applied(parent === undefined ? FileTree.empty : this.version(parent).tree, changes)
  }
}

/** How many questions about a file have no answer yet. */
export function openQuestions({ presence, name, text }: FileMerge, choice: FileChoice = {}): number {
  return Number(presence !== undefined && !choice.presence) + Number(name !== undefined && !choice.name)
    + (text?.conflicts.filter((_, i) => !choice.text?.[i]).length ?? 0)
}

const applied = (tree: FileTree, changes: readonly FileChange[]) => changes.reduce((t, c) => t.set(c.file, c.to), tree)

/** Two files cannot share a path, and a file cannot also be a folder. O(files). */
function checkPaths(changes: readonly FileChange[], tree: FileTree): void {
  const owners = new Map<string, number>()
  const folders = new Set<string>()
  const moved = new Set(changes.map((c) => c.file))
  const states = [...tree.entries()]
  // Unchanged files first, so the message names the path that was already there.
  for (const [file, { path }] of [...states.filter(([f]) => !moved.has(f)), ...states.filter(([f]) => moved.has(f))]) {
    if (owners.has(path)) throw new RangeError(`${path} already exists`)
    if (folders.has(path)) throw new RangeError(`${path} is a folder`)
    owners.set(path, file)
    for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
      const folder = path.slice(0, i)
      if (owners.has(folder)) throw new RangeError(`${folder} is a file`)
      folders.add(folder)
    }
  }
}
