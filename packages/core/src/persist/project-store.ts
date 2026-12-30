/**
 * Projects in IndexedDB. The object stores are described in db.ts.
 *
 * One save is one transaction for text, versions, entries and the summary, so a crash or an
 * error leaves either the old state or the new one, and never entries without their text.
 *
 * Documents written by Rootline 1.0 are listed and opened as projects with one file.
 * Opening one writes nothing. Its first save adds the project's records and removes the old
 * summary; the text records stay where they are.
 */
import { type History } from '../history.ts'
import { Project, type ProjectOptions } from '../project.ts'
import { CorruptDocumentError, importHistory } from './codec.ts'
import { done, finished, openDatabase, range } from './db.ts'
import { exportProject, importProject, isProjectFile, loadProject, type LoadedProject, type ProjectBatch, type ProjectReport, ProjectWriter, type StoredFile } from './project-codec.ts'
import { type DocMeta, DocumentStore, MissingDocumentError } from './store.ts'

export interface ProjectMeta {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  head: number
  entries: number
  /** Files in the current state. */
  files: number
  /** The first few of them, for the project list. */
  paths: string[]
  lineNames: [number, string][]
}

export interface ProjectSaveStats {
  files: number
  entries: number
  versions: number
  nodes: number
}

/** `doc` is the key of the file's records in `nodes` and `versions`. */
interface FileRow extends Omit<StoredFile, 'nodes' | 'versions'> {
  project: string
  doc: string
}

interface Known {
  writer: ProjectWriter
  /** Files whose records are not under the usual key: the text of an old document. */
  docs: Map<number, string>
}

const PATHS_SHOWN = 5
const ALL = ['projects', 'files', 'entries', 'nodes', 'versions', 'quarantine', 'docs']
const docOf = (project: string, file: number) => `${project}/${file}`
/** "/" is followed by "0", so this covers every file of a project. */
const filesOf = (project: string) => IDBKeyRange.bound([`${project}/`], [`${project}0`])

/** A document's title as a file name that every system accepts. */
const nameFor = (title: string) => `${title.replace(/[<>:"/\\|?*\0-\x1f\x7f]/g, '-').trim().slice(0, 80).replace(/^\.+$/, '') || 'document'}.txt`

const asProject = (d: DocMeta): ProjectMeta => ({
  id: d.id, title: d.title, createdAt: d.createdAt, updatedAt: d.updatedAt, head: d.head, entries: d.versions,
  files: 1, paths: [nameFor(d.title)], lineNames: d.lineNames ?? [],
})

export class ProjectStore {
  private readonly db: IDBDatabase
  private readonly now: () => number
  private readonly old: DocumentStore
  /** Keyed by the object: a save must never use what is known about another loaded copy. */
  private readonly known = new WeakMap<Project, Known>()

  private constructor(db: IDBDatabase, now: () => number) {
    this.db = db
    this.now = now
    this.old = DocumentStore.of(db, now)
  }

  static async open(factory: IDBFactory = indexedDB, name = 'rootline', now: () => number = Date.now): Promise<ProjectStore> {
    return new ProjectStore(await openDatabase(factory, name), now)
  }

  close(): void {
    this.db.close()
  }

  /** Newest first, old documents included. */
  async list(): Promise<ProjectMeta[]> {
    const tx = this.db.transaction(['projects', 'docs'])
    const [projects, docs] = await Promise.all([
      done(tx.objectStore('projects').getAll() as IDBRequest<ProjectMeta[]>),
      done(tx.objectStore('docs').getAll() as IDBRequest<DocMeta[]>),
    ])
    return [...projects, ...docs.map(asProject)].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async create(title: string, files: readonly (readonly [path: string, text: string])[] = [], options: ProjectOptions = {}): Promise<{ id: string; project: Project }> {
    const project = new Project(files, options)
    return { id: await this.add(title, project), project }
  }

  /** Stores a whole project as a new one. */
  async add(title: string, project: Project): Promise<string> {
    const id = crypto.randomUUID()
    this.known.set(project, { writer: new ProjectWriter(project), docs: new Map() })
    await this.write(id, project, { title, createdAt: this.now() })
    return id
  }

  async load(id: string, options: ProjectOptions = {}): Promise<{ project: Project; report: ProjectReport; meta: ProjectMeta }> {
    const tx = this.db.transaction(['projects', 'files', 'entries', 'nodes', 'versions'])
    const ok = finished(tx)
    const get = tx.objectStore('projects').get(id) as IDBRequest<ProjectMeta | undefined>
    const entries = tx.objectStore('entries').getAll(range(id))
    const rows = tx.objectStore('files').getAll(range(id)) as IDBRequest<FileRow[]>
    const parts: [FileRow, IDBRequest<unknown[]>, IDBRequest<unknown[]>][] = []
    rows.onsuccess = () => {
      for (const row of rows.result) {
        if (typeof row.doc === 'string') parts.push([row, tx.objectStore('nodes').getAll(range(row.doc)), tx.objectStore('versions').getAll(range(row.doc))])
      }
    }
    await ok
    const meta = get.result
    if (!meta) return this.loadOld(id, options)
    const files = parts.map(([row, nodes, versions]): StoredFile => ({ ...row, nodes: nodes.result, versions: versions.result }))
    const loaded = loadProject({ files, entries: entries.result, head: meta.head, lineNames: meta.lineNames }, options)
    const { project, writer, report } = loaded
    const docs = new Map(parts.map(([row]) => [row.id, row.doc]))
    if (report.dropped > 0 || report.files.length > 0) await this.setAside(meta, loaded, files, entries.result, docs)
    this.known.set(project, { writer, docs })
    return { project, report, meta }
  }

  private async loadOld(id: string, options: ProjectOptions): Promise<{ project: Project; report: ProjectReport; meta: ProjectMeta }> {
    const { history, report, meta } = await this.old.load(id)
    const project = Project.fromHistory(history, nameFor(meta.title), options)
    const writer = new ProjectWriter(project, new Map([[0, this.old.writerOf(history)!]]))
    this.known.set(project, { writer, docs: new Map([[0, id]]) })
    return { project, report: { ...report, files: [] }, meta: asProject(meta) }
  }

  /**
   * After a damaged load, the numbers of lost versions and entries will be used again, so
   * the old records must go, or old entries would show new text. Everything that is dropped
   * or rewritten is first copied into the quarantine store, in the same transaction.
   */
  private async setAside(meta: ProjectMeta, { project, report, trimmed }: LoadedProject, files: StoredFile[], entries: { id?: unknown }[], docs: Map<number, string>): Promise<void> {
    const { id } = meta
    const cut = new Set<unknown>(trimmed.map((e) => e.id))
    const damaged = new Set(report.files.map((f) => f.file))
    const tx = this.db.transaction(ALL, 'readwrite')
    const ok = finished(tx)
    tx.objectStore('quarantine').add({
      doc: id, at: this.now(),
      entries: entries.filter((e) => cut.has(e.id) || !(Number(e.id) < report.kept)),
      files: files.filter((f) => damaged.has(f.id)),
    })
    const entryStore = tx.objectStore('entries')
    entryStore.delete(IDBKeyRange.bound([id, report.kept], [id, Infinity]))
    for (const e of trimmed) entryStore.put({ project: id, ...e })
    for (const { file, kept } of report.files) {
      const doc = docs.get(file) ?? docOf(id, file)
      tx.objectStore('versions').delete(IDBKeyRange.bound([doc, kept], [doc, Infinity]))
      if (kept > 0) continue // its row still holds: node numbers only go up
      tx.objectStore('nodes').delete(range(doc))
      tx.objectStore('files').put({ project: id, id: file, doc, maxLeaf: project.history(file).maxLeaf, nextNodeId: 0, lost: true } satisfies FileRow)
    }
    const projects = tx.objectStore('projects')
    const get = projects.get(id) as IDBRequest<ProjectMeta | undefined>
    get.onsuccess = () => { if (get.result) projects.put({ ...get.result, ...summary(project) }) }
    await ok
  }

  /** Writes what changed since the last save. The project must come from this store. */
  save(id: string, project: Project): Promise<ProjectSaveStats> {
    return this.write(id, project)
  }

  // Follow-up requests are issued from success callbacks, never after an `await`: some
  // browsers commit a transaction as soon as control returns to the event loop.

  private async write(id: string, project: Project, created?: { title: string; createdAt: number }): Promise<ProjectSaveStats> {
    const known = this.known.get(project)
    if (!known) throw new RangeError('this project was not loaded from this store')
    const batch = known.writer.collect()
    const tx = this.db.transaction(['projects', 'files', 'entries', 'nodes', 'versions', 'docs'], 'readwrite')
    const ok = finished(tx)
    let failure: unknown
    const attempt = (step: () => void) => {
      try {
        step()
      } catch (e) {
        failure = e
        tx.abort()
      }
    }
    if (created) attempt(() => this.put(tx, id, project, batch, known.docs, created))
    else {
      // Reading the title here means a rename or removal at the same time is never undone.
      const get = tx.objectStore('projects').get(id) as IDBRequest<ProjectMeta | undefined>
      get.onsuccess = () => {
        if (get.result) return attempt(() => this.put(tx, id, project, batch, known.docs, get.result!))
        const old = tx.objectStore('docs').get(id) as IDBRequest<DocMeta | undefined>
        old.onsuccess = () => attempt(() => {
          if (!old.result) throw new MissingDocumentError(id)
          this.put(tx, id, project, batch, known.docs, old.result)
          tx.objectStore('docs').delete(id)
        })
      }
    }
    await ok.catch((e: unknown) => { throw failure ?? e })
    known.writer.confirm(batch)
    return {
      files: batch.files.length, entries: batch.entries.length,
      versions: batch.files.reduce((n, f) => n + f.batch.versions.length, 0), nodes: batch.files.reduce((n, f) => n + f.batch.nodes.length, 0),
    }
  }

  private put(tx: IDBTransaction, id: string, project: Project, { files, entries }: ProjectBatch, docs: Map<number, string>, { title, createdAt }: { title: string; createdAt: number }): void {
    const [nodes, versions, rows, entryStore] = ['nodes', 'versions', 'files', 'entries'].map((s) => tx.objectStore(s)) as [IDBObjectStore, IDBObjectStore, IDBObjectStore, IDBObjectStore]
    for (const { file, maxLeaf, batch } of files) {
      const doc = docs.get(file) ?? docOf(id, file)
      for (const n of batch.nodes) nodes.put({ doc, ...n })
      for (const v of batch.versions) versions.put({ doc, ...v })
      rows.put({ project: id, id: file, doc, maxLeaf, nextNodeId: batch.nextNodeId } satisfies FileRow)
    }
    for (const e of entries) entryStore.put({ project: id, ...e })
    tx.objectStore('projects').put({ id, title, createdAt, updatedAt: this.now(), ...summary(project) } satisfies ProjectMeta)
  }

  async rename(id: string, title: string): Promise<void> {
    const tx = this.db.transaction(['projects', 'docs'], 'readwrite')
    const ok = finished(tx)
    let found = false
    for (const name of ['projects', 'docs']) {
      const store = tx.objectStore(name)
      const get = store.get(id) as IDBRequest<object | undefined>
      get.onsuccess = () => {
        if (!get.result) return
        found = true
        store.put({ ...get.result, title })
      }
    }
    await ok
    if (!found) throw new MissingDocumentError(id)
  }

  async remove(id: string): Promise<void> {
    const tx = this.db.transaction(ALL, 'readwrite')
    const ok = finished(tx)
    for (const name of ['projects', 'docs']) tx.objectStore(name).delete(id)
    for (const name of ['files', 'entries']) tx.objectStore(name).delete(range(id))
    for (const name of ['nodes', 'versions']) {
      tx.objectStore(name).delete(range(id)) // a converted document keeps its text here
      tx.objectStore(name).delete(filesOf(id))
    }
    const q = tx.objectStore('quarantine')
    const keys = q.index('doc').getAllKeys(id)
    keys.onsuccess = () => { for (const key of keys.result) q.delete(key) }
    await ok
  }

  /**
   * Deletes stored nodes that no version uses any more; saving while someone types leaves
   * some. Nodes written since are left alone: their numbers are above the ones known here.
   */
  async prune(id: string, project: Project): Promise<number> {
    const known = this.known.get(project)
    if (!known) throw new RangeError('this project was not loaded from this store')
    const tx = this.db.transaction('nodes', 'readwrite')
    const ok = finished(tx)
    const store = tx.objectStore('nodes')
    let removed = 0
    for (const [file, writer] of known.writer.stored()) {
      const doc = known.docs.get(file) ?? docOf(id, file)
      const live = writer.liveNodeIds()
      const keys = store.getAllKeys(IDBKeyRange.bound([doc, -Infinity], [doc, writer.nextNodeId], false, true))
      keys.onsuccess = () => {
        for (const key of keys.result) {
          if (live.has((key as [string, number])[1])) continue
          store.delete(key)
          removed++
        }
      }
    }
    await ok
    return removed
  }

  async exportJson(id: string): Promise<string> {
    const { project, meta } = await this.load(id)
    return exportProject(project, meta.title)
  }

  /** Reads a project file, or a history file from Rootline. */
  async importJson(json: string): Promise<{ id: string; report: ProjectReport }> {
    let data: unknown
    try {
      data = JSON.parse(json)
    } catch {
      throw new CorruptDocumentError('the file is not valid JSON')
    }
    if (isProjectFile(data)) {
      const { project, report, title } = importProject(data)
      return { id: await this.add(title, project), report }
    }
    const { history, report, title }: { history: History; report: Omit<ProjectReport, 'files'>; title: string } = importHistory(json)
    return { id: await this.add(title, Project.fromHistory(history, nameFor(title))), report: { ...report, files: [] } }
  }
}

function summary(project: Project): Pick<ProjectMeta, 'head' | 'entries' | 'files' | 'paths' | 'lineNames'> {
  const files = project.files()
  return { head: project.head.id, entries: project.size, files: files.length, paths: files.slice(0, PATHS_SHOWN).map((f) => f.path), lineNames: [...project.lineNames] }
}
