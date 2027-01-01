/**
 * Turning a Project into storable records and back.
 *
 * Every file is stored as its own history (see codec.ts). An entry stores what it changed,
 * not the state of every file; the states are rebuilt from the changes when loading.
 *
 * Loading trusts nothing. A bad entry ends the history before it, because later entries
 * build on it. A file whose own history is damaged loses only what cannot be read: entries
 * leave out changes that point at a lost version, so the file keeps its last readable state
 * and every other file keeps everything.
 */
import { History } from '../history.ts'
import { type Entry, ENTRY_KINDS, type EntryKind, type FileChange, type FileForm, Project, type ProjectOptions, tidyPath } from '../project.ts'
import type { Version } from '../history.ts'
import { MOST_RUNS, readRun, type Run } from '../runs.ts'
import { HistoryAssembler } from './assemble.ts'
import { CorruptDocumentError, hash53, HistoryWriter, isInt, isObj, isTime, loadHistory, type NodeRecord, restoreLineNames, type SaveBatch, type VersionRecord } from './codec.ts'

type StoredChange = [file: number, path: string | null, version: number | null]

export interface EntryRecord {
  id: number
  parents: number[]
  createdAt: number
  updatedAt: number
  label?: string
  kind: EntryKind
  changes: StoredChange[]
  /** Over everything that never changes once the entry exists. */
  hash: number
}

export interface FileBatch {
  file: number
  maxLeaf: number
  /** Versions in the file's history, new and old. */
  size: number
  batch: SaveBatch
}

/** What one save must write. Write it in a single transaction, then call `confirm`. */
export interface ProjectBatch {
  files: FileBatch[]
  entries: EntryRecord[]
  head: number
  lineNames: [number, string][]
  /** Written in full each time, like the names; most files have none. */
  forms: [number, FileForm][]
  runs: Run[]
}

export interface ProjectSnapshot extends ProjectBatch {
  /** Files that could not be read. They only keep the numbers of the others. */
  lost: number[]
  /** False for an old document that has not been saved as a project yet. */
  stored: boolean
}

export interface StoredFile {
  id: number
  maxLeaf: number
  nextNodeId?: number
  nodes: readonly unknown[]
  versions: readonly unknown[]
  /** Could not be read on an earlier visit, and was reported then. */
  lost?: boolean
}

export interface FileReport {
  file: number
  /** The last path the file had. */
  path: string | null
  /** Versions that could be read; none when the whole file is lost. */
  kept: number
  dropped: number
  problem: string
}

export interface ProjectReport {
  /** Entries loaded: ids 0 .. kept-1. */
  kept: number
  dropped: number
  problem: string | null
  /** Only the files that lost something. */
  files: FileReport[]
}

export interface LoadedProject {
  project: Project
  writer: ProjectWriter
  report: ProjectReport
  /** Entries that differ from what is stored, because a file they changed is damaged. */
  trimmed: EntryRecord[]
}

const entryHash = (id: number, parents: readonly number[], createdAt: number, kind: string, changes: readonly StoredChange[]) =>
  hash53(JSON.stringify([id, parents, createdAt, kind, changes]))

function entryRecord({ id, parents, createdAt, updatedAt, label, kind, changes: list }: Omit<Entry, 'tree' | 'depth' | 'sealed'>): EntryRecord {
  const changes = list.map(({ file, to }): StoredChange => [file, to?.path ?? null, to?.version ?? null])
  const rec: EntryRecord = { id, parents: [...parents], createdAt, updatedAt, kind, changes, hash: entryHash(id, parents, createdAt, kind, changes) }
  if (label !== undefined) rec.label = label
  return rec
}

/** Remembers what is stored, so each save collects only what changed. Two steps, as in HistoryWriter. */
export class ProjectWriter {
  private readonly project: Project
  private readonly writers = new Map<number, HistoryWriter>()
  /** The newest version of each file when it was last stored. Only the newest one ever changes. */
  private readonly storedFiles = new Map<number, Version>()
  private readonly storedEntries: (Entry | undefined)[] = []
  private readonly lost: ReadonlySet<number>
  private readonly pending = new WeakMap<ProjectBatch, { files: Map<number, Version>; entries: Entry[] }>()

  /** `known`: the writers of files already in storage. `stored`: the project's own records are too. */
  constructor(project: Project, known: ReadonlyMap<number, HistoryWriter> = new Map(), stored = false, lost: ReadonlySet<number> = new Set()) {
    this.project = project
    this.lost = lost
    for (const [file, writer] of known) {
      this.writers.set(file, writer)
      if (stored) this.storedFiles.set(file, newest(project.history(file)))
    }
    if (stored) for (let id = 0; id < project.size; id++) this.storedEntries[id] = project.version(id)
  }

  /** O(files + entries) to find what changed, plus the cost of each changed file. */
  collect(): ProjectBatch {
    const p = this.project
    const files: FileBatch[] = []
    const newestOf = new Map<number, Version>()
    for (let file = 0; file < p.fileCount; file++) {
      const h = p.history(file)
      const last = newest(h)
      if (this.lost.has(file) || this.storedFiles.get(file) === last) continue
      let writer = this.writers.get(file)
      if (!writer) this.writers.set(file, writer = new HistoryWriter(h))
      files.push({ file, maxLeaf: h.maxLeaf, size: h.size, batch: writer.collect() })
      newestOf.set(file, last)
    }
    const entries: Entry[] = []
    for (let id = 0; id < p.size; id++) if (this.storedEntries[id] !== p.version(id)) entries.push(p.version(id))
    const batch: ProjectBatch = { files, entries: entries.map(entryRecord), head: p.head.id, lineNames: [...p.lineNames], forms: [...p.fileForms], runs: [...p.runs] }
    this.pending.set(batch, { files: newestOf, entries })
    return batch
  }

  /** Call once the batch is safely stored. */
  confirm(batch: ProjectBatch): void {
    const p = this.pending.get(batch)
    if (!p) throw new RangeError('unknown batch')
    for (const { file, batch: b } of batch.files) this.writers.get(file)!.confirm(b)
    for (const [file, last] of p.files) this.storedFiles.set(file, last)
    for (const e of p.entries) this.storedEntries[e.id] = e
    this.pending.delete(batch)
  }

  /** Everything as it is stored, so that another thread can rebuild the project (see ProjectAssembler). */
  snapshot(): ProjectSnapshot {
    const files = [...this.writers].map(([file, writer]): FileBatch => {
      const { maxLeaf, size } = this.project.history(file)
      return { file, maxLeaf, size, batch: writer.snapshot() }
    })
    const entries = Array.from({ length: this.project.size }, (_, id) => entryRecord(this.project.version(id)))
    return { files, entries, head: this.project.head.id, lineNames: [...this.project.lineNames], forms: [...this.project.fileForms], runs: [...this.project.runs], lost: [...this.lost], stored: this.storedEntries.length > 0 }
  }

  /** The writers of all stored files, for cleaning up. */
  stored(): ReadonlyMap<number, HistoryWriter> {
    return this.writers
  }
}

const newest = (h: History) => h.version(h.size - 1)

/**
 * Builds a Project from records that arrive in pieces. The storage worker has validated them
 * (`loadProject`), and the page must not repeat that, so records are trusted here.
 */
export class ProjectAssembler {
  private readonly files = new Map<number, HistoryAssembler>()
  private readonly entries: EntryRecord[] = []

  constructor(files: readonly Pick<FileBatch, 'file' | 'maxLeaf'>[]) {
    for (const { file, maxLeaf } of files) this.files.set(file, new HistoryAssembler(maxLeaf))
  }

  addNodes(file: number, records: readonly NodeRecord[]): void {
    this.files.get(file)!.addNodes(records)
  }

  putVersions(file: number, records: readonly VersionRecord[]): void {
    this.files.get(file)!.putVersions(records)
  }

  addEntries(records: readonly EntryRecord[]): void {
    this.entries.push(...records)
  }

  finish(
    { files, head, lineNames, forms, runs, lost, stored }: Pick<ProjectSnapshot, 'head' | 'lineNames' | 'forms' | 'runs' | 'lost' | 'stored'> & { files: readonly { file: number; size: number; batch: Pick<SaveBatch, 'nextNodeId'> }[] },
    options: ProjectOptions = {},
  ): { project: Project; writer: ProjectWriter } {
    const histories: History[] = []
    const writers = new Map<number, HistoryWriter>()
    for (const file of lost) histories[file] = new History('', options)
    for (const { file, size, batch } of files) {
      const { history, writer } = this.files.get(file)!.finish(size - 1, batch.nextNodeId)
      histories[file] = history
      writers.set(file, writer)
    }
    const entries = this.entries.map(({ hash: _, changes, ...e }) => ({
      ...e, changes: changes.map(([file, path, version]): FileChange => ({ file, to: path === null ? null : { path, version: version! } })),
    }))
    const project = Project.restore(histories, entries, head, options)
    restoreLineNames(project, lineNames)
    restoreForms(project, forms)
    restoreRuns(project, runs)
    return { project, writer: new ProjectWriter(project, writers, stored, new Set(lost)) }
  }
}

/** Bad ones are skipped: a file can be used without them. */
function restoreForms(p: Project, raw: unknown): void {
  if (!Array.isArray(raw)) return
  for (const f of raw as unknown[]) {
    if (!Array.isArray(f) || !isInt(f[0]) || f[0] >= p.fileCount || !isObj(f[1])) continue
    p.setForm(f[0], { ...(f[1].crlf === true && { crlf: true }), ...(f[1].bom === true && { bom: true }) })
  }
}

/** Runs that make no sense are left out: they only tell what happened. */
function restoreRuns(p: Project, raw: unknown): void {
  if (!Array.isArray(raw)) return
  for (const r of raw.slice(-MOST_RUNS)) {
    const run = readRun(r, p.size, p.fileCount)
    if (run) p.addRun(run)
  }
}

/** Only paths that this program would have written itself, so that nothing outside a project can be named. */
function isPath(x: unknown): x is string {
  try {
    return typeof x === 'string' && tidyPath(x) === x
  } catch {
    return false
  }
}

/** A stored entry, or why it cannot be used. */
function readEntry(raw: unknown, id: number): Omit<Entry, 'tree' | 'depth' | 'sealed'> | string {
  if (!isObj(raw)) return `entry ${id} is missing`
  const { parents, createdAt, updatedAt, label, kind, changes, hash } = raw
  if (!Array.isArray(parents) || (id === 0 ? parents.length !== 0 : parents.length < 1 || parents.length > 2)
    || !parents.every((p) => isInt(p) && p < id)) return `entry ${id} has invalid parents`
  if (!isTime(createdAt) || !isTime(updatedAt)) return `entry ${id} has invalid times`
  if (label !== undefined && (typeof label !== 'string' || !label.trim())) return `entry ${id} has an invalid label`
  if (!ENTRY_KINDS.includes(kind as EntryKind) || !Array.isArray(changes)) return `entry ${id} is unreadable`
  const list: FileChange[] = []
  for (const c of changes as unknown[]) {
    if (!Array.isArray(c) || !isInt(c[0])) return `entry ${id} is unreadable`
    if (c[1] === null && c[2] === null) list.push({ file: c[0], to: null })
    else if (isPath(c[1]) && isInt(c[2])) list.push({ file: c[0], to: { path: c[1], version: c[2] } })
    else return `entry ${id} is unreadable`
  }
  if (hash !== entryHash(id, parents as number[], createdAt, kind as string, changes as StoredChange[])) return `entry ${id} fails its integrity check`
  const e = { id, parents: [...parents] as number[], createdAt, updatedAt, kind: kind as EntryKind, changes: list }
  return label === undefined ? e : { ...e, label: label as string }
}

const SPARE = 1000

/** Rebuilds a project from records in any order. Throws CorruptDocumentError only if its first entry is unusable. */
export function loadProject(
  input: { files: readonly StoredFile[]; entries: readonly unknown[]; head: number; lineNames?: unknown; forms?: unknown; runs?: unknown }, options: ProjectOptions = {},
): LoadedProject {
  const byId = new Map<number, unknown>()
  for (const e of input.entries) if (isObj(e) && isInt(e.id) && !byId.has(e.id)) byId.set(e.id, e)
  const entries: Omit<Entry, 'tree' | 'depth' | 'sealed'>[] = []
  let problem: string | null = null
  // Files are numbered one after another. Damage can leave holes, but not a number far beyond.
  const seen = new Set(input.files.map((f) => f.id))
  for (let id = 0; id < input.entries.length || byId.has(id); id++) {
    const e = readEntry(byId.get(id), id)
    if (typeof e === 'string') {
      problem = e
      break
    }
    const far = e.changes.find((c) => c.file > seen.size * 2 + SPARE)
    if (far) {
      problem = `entry ${id} names a file that cannot exist`
      break
    }
    for (const c of e.changes) seen.add(c.file)
    entries.push(e)
  }
  if (entries.length === 0) throw new CorruptDocumentError(problem ?? 'the project has no history')

  const paths = new Map<number, string>()
  let count = 0
  for (const e of entries) {
    for (const { file, to } of e.changes) {
      count = Math.max(count, file + 1)
      if (to) paths.set(file, to.path)
    }
  }
  const stored = new Map(input.files.map((f) => [f.id, f]))
  for (const id of stored.keys()) if (id <= seen.size * 2 + SPARE) count = Math.max(count, id + 1)
  const histories: History[] = []
  const writers = new Map<number, HistoryWriter>()
  const lost = new Set<number>()
  const files: FileReport[] = []
  for (let file = 0; file < count; file++) {
    const f = stored.get(file)
    try {
      if (!f) throw new CorruptDocumentError(`the record of file ${file} is missing`)
      if (f.lost) throw null
      const { history, writer, report } = loadHistory({ nodes: f.nodes, versions: f.versions, head: f.versions.length - 1, maxLeaf: f.maxLeaf, ...(f.nextNodeId === undefined ? {} : { nextNodeId: f.nextNodeId }) })
      histories.push(history)
      writers.set(file, writer)
      if (report.problem) files.push({ file, path: paths.get(file) ?? null, kept: report.kept, dropped: report.dropped, problem: report.problem })
    } catch (e) {
      if (e !== null && !(e instanceof CorruptDocumentError)) throw e
      // Nothing points at it any more; it only keeps the numbers of the other files.
      histories.push(new History('', options))
      lost.add(file)
      if (e) files.push({ file, path: paths.get(file) ?? null, kept: 0, dropped: f?.versions.length ?? 0, problem: e.message })
    }
  }

  const trimmed: EntryRecord[] = []
  const usable = entries.map((e) => {
    const changes = e.changes.filter(({ file, to }) => !lost.has(file) && (!to || to.version < histories[file]!.size))
    if (changes.length === e.changes.length) return e
    const cut = { ...e, changes }
    trimmed.push(entryRecord(cut))
    return cut
  })
  const head = isInt(input.head) && input.head < usable.length ? input.head : usable.length - 1
  const project = Project.restore(histories, usable, head, options)
  restoreLineNames(project, input.lineNames)
  restoreForms(project, input.forms)
  restoreRuns(project, input.runs)
  const report = { kept: usable.length, dropped: Math.max(0, input.entries.length - usable.length), problem, files }
  return { project, writer: new ProjectWriter(project, writers, true, lost), report, trimmed }
}

// ---------------------------------------------------------------- files

const FORMAT = 'tte-project'

/** The whole project with its history as one JSON document. */
export function exportProject(project: Project, title: string): string {
  const { files, entries, head, lineNames, forms, runs } = new ProjectWriter(project).collect()
  return JSON.stringify({
    format: FORMAT, formatVersion: 1, title, head, lineNames, forms, runs, entries,
    files: files.map(({ file, maxLeaf, batch }) => ({ id: file, maxLeaf, nodes: batch.nodes, versions: batch.versions })),
  })
}

export const isProjectFile = (data: unknown): data is Record<string, unknown> => isObj(data) && data.format === FORMAT

export function importProject(data: Record<string, unknown>, options: ProjectOptions = {}): { project: Project; report: ProjectReport; title: string } {
  const { files, entries, head, lineNames, forms, runs, title, formatVersion } = data
  if (formatVersion !== 1 || !Array.isArray(files) || !Array.isArray(entries)) throw new CorruptDocumentError('the file has no project history')
  const readable = files.filter((f): f is StoredFile & Record<string, unknown> => isObj(f) && isInt(f.id) && Array.isArray(f.nodes) && Array.isArray(f.versions))
  const { project, report } = loadProject({ files: readable, entries, head: isInt(head) ? head : 0, lineNames, forms, runs }, options)
  return { project, report, title: typeof title === 'string' ? title : 'Imported project' }
}
