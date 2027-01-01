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
import { type FileForm, Project, type ProjectOptions } from '../project.ts'
import type { Run } from '../runs.ts'
import { CorruptDocumentError, importHistory, type NodeRecord } from './codec.ts'
import { done, finished, openDatabase, range } from './db.ts'
import { exportProject, importProject, isProjectFile, loadProject, type LoadedProject, type ProjectBatch, type ProjectReport, type ProjectSnapshot, ProjectWriter, type StoredFile } from './project-codec.ts'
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
  /** Missing in projects saved before files had forms. */
  forms?: [number, FileForm][]
  /** Missing in projects saved before runs were recorded. */
  runs?: Run[]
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

/** What the project list shows about a project. */
export type ProjectInfo = Pick<ProjectMeta, 'entries' | 'files' | 'paths'>

const PATHS_SHOWN = 5
const ALL = ['projects', 'files', 'entries', 'nodes', 'packs', 'versions', 'quarantine', 'docs']
/** So that one damaged record cannot cost much. */
const MOST_IN_PACK = 500
/** Packs of one file after which cleaning up joins them. */
const MANY = 20
interface Pack { doc: string; first: number; nodes: NodeRecord[] }
const inPacks = (doc: string, nodes: readonly NodeRecord[]) =>
  Array.from({ length: Math.ceil(nodes.length / MOST_IN_PACK) }, (_, i): Pack => {
    const some = nodes.slice(i * MOST_IN_PACK, (i + 1) * MOST_IN_PACK)
    return { doc, first: some[0]!.id, nodes: some }
  })
const unpacked = (packs: readonly unknown[]) => packs.flatMap((p): unknown[] => { const { nodes } = Object(p) as { nodes?: unknown }; return Array.isArray(nodes) ? nodes : [] })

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
  private readonly known = new WeakMap<Project, ProjectWriter>()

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
    this.known.set(project, new ProjectWriter(project))
    await this.write(id, project, { title, createdAt: this.now() })
    return id
  }

  async load(id: string, options: ProjectOptions = {}): Promise<{ project: Project; report: ProjectReport; meta: ProjectMeta }> {
    const tx = this.db.transaction(['projects', 'files', 'entries', 'nodes', 'packs', 'versions'])
    const ok = finished(tx)
    const get = tx.objectStore('projects').get(id) as IDBRequest<ProjectMeta | undefined>
    const entries = tx.objectStore('entries').getAll(range(id))
    const rows = tx.objectStore('files').getAll(range(id)) as IDBRequest<FileRow[]>
    const parts: { row: FileRow; nodes: IDBRequest<unknown[]>; packs: IDBRequest<unknown[]>; versions: IDBRequest<unknown[]> }[] = []
    rows.onsuccess = () => {
      for (const row of rows.result) {
        if (typeof row.doc !== 'string') continue
        const [nodes, packs, versions] = ['nodes', 'packs', 'versions'].map((s) => tx.objectStore(s).getAll(range(row.doc))) as [IDBRequest<unknown[]>, IDBRequest<unknown[]>, IDBRequest<unknown[]>]
        parts.push({ row, nodes, packs, versions })
      }
    }
    await ok
    const meta = get.result
    if (!meta) return this.loadOld(id, options)
    const files = parts.map(({ row, nodes, packs, versions }): StoredFile => ({ ...row, nodes: [...nodes.result, ...unpacked(packs.result)], versions: versions.result }))
    const loaded = loadProject({ files, entries: entries.result, head: meta.head, lineNames: meta.lineNames, forms: meta.forms, runs: meta.runs }, options)
    const { project, writer, report } = loaded
    const docs = new Map(parts.map(({ row }) => [row.id, row.doc]))
    if (report.dropped > 0 || report.files.length > 0) await this.setAside(meta, loaded, files, entries.result, docs)
    this.known.set(project, writer)
    return { project, report, meta }
  }

  private async loadOld(id: string, options: ProjectOptions): Promise<{ project: Project; report: ProjectReport; meta: ProjectMeta }> {
    const { history, report, meta } = await this.old.load(id)
    const project = Project.fromHistory(history, nameFor(meta.title), options)
    const writer = new ProjectWriter(project, new Map([[0, this.old.writerOf(history)!]]))
    this.known.set(project, writer)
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
    // The records of a file whose own row is missing were not read yet. Requests are answered in
    // the order they are made, so these see everything before it is deleted below.
    const read = new Set(files.map((f) => f.id))
    const unread = report.files.filter((f) => !read.has(f.file)).map(({ file }) => ({
      id: file, parts: ['nodes', 'packs', 'versions'].map((s) => tx.objectStore(s).getAll(range(docOf(id, file))) as IDBRequest<unknown[]>) as [IDBRequest<unknown[]>, IDBRequest<unknown[]>, IDBRequest<unknown[]>],
    }))
    const aside = { doc: id, at: this.now(), entries: entries.filter((e) => cut.has(e.id) || !(Number(e.id) < report.kept)), files: files.filter((f) => damaged.has(f.id)) as unknown[] }
    // Any answer that comes after those will do as the moment to write them down.
    tx.objectStore('projects').count().onsuccess = () => {
      for (const { id, parts: [nodes, packs, versions] } of unread) aside.files.push({ id, nodes: [...nodes.result, ...unpacked(packs.result)], versions: versions.result })
      tx.objectStore('quarantine').add(aside)
    }
    const entryStore = tx.objectStore('entries')
    entryStore.delete(IDBKeyRange.bound([id, report.kept], [id, Infinity]))
    for (const e of trimmed) entryStore.put({ project: id, ...e })
    for (const { file, kept } of report.files) {
      const doc = docs.get(file) ?? docOf(id, file)
      tx.objectStore('versions').delete(IDBKeyRange.bound([doc, kept], [doc, Infinity]))
      if (kept > 0) continue // its row still holds: node numbers only go up
      for (const s of ['nodes', 'packs']) tx.objectStore(s).delete(range(doc))
      tx.objectStore('files').put({ project: id, id: file, doc, maxLeaf: project.history(file).maxLeaf, nextNodeId: 0, lost: true } satisfies FileRow)
    }
    const projects = tx.objectStore('projects')
    const get = projects.get(id) as IDBRequest<ProjectMeta | undefined>
    get.onsuccess = () => { if (get.result) projects.put({ ...get.result, ...projectInfo(project), head: project.head.id, lineNames: [...project.lineNames], forms: [...project.fileForms], runs: [...project.runs] }) }
    await ok
  }

  /** Writes what changed since the last save. The project must come from this store. */
  save(id: string, project: Project): Promise<ProjectSaveStats> {
    return this.write(id, project)
  }

  // Follow-up requests are issued from success callbacks, never after an `await`: some
  // browsers commit a transaction as soon as control returns to the event loop.

  private async write(id: string, project: Project, created?: { title: string; createdAt: number }): Promise<ProjectSaveStats> {
    const writer = this.known.get(project)
    if (!writer) throw new RangeError('this project was not loaded from this store')
    const batch = writer.collect()
    await this.writeBatch(id, batch, projectInfo(project), created)
    writer.confirm(batch)
    return {
      files: batch.files.length, entries: batch.entries.length,
      versions: batch.files.reduce((n, f) => n + f.batch.versions.length, 0), nodes: batch.files.reduce((n, f) => n + f.batch.nodes.length, 0),
    }
  }

  /** Writes a batch collected elsewhere, by a writer that started from `snapshot`. Confirm it there once this resolves. */
  async writeBatch(id: string, batch: ProjectBatch, info: ProjectInfo, created?: { title: string; createdAt: number }): Promise<void> {
    const tx = this.db.transaction(['projects', 'files', 'entries', 'packs', 'versions', 'docs'], 'readwrite')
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
    const put = ({ title, createdAt }: { title: string; createdAt: number }, converting = false) => attempt(() => {
      const rows = tx.objectStore('files')
      for (const f of batch.files) {
        // A converted document keeps its text under its own key; its row says so.
        const get = rows.get([id, f.file]) as IDBRequest<FileRow | undefined>
        get.onsuccess = () => attempt(() => this.putFile(tx, id, get.result?.doc ?? (converting && f.file === 0 ? id : docOf(id, f.file)), f))
      }
      for (const e of batch.entries) tx.objectStore('entries').put({ project: id, ...e })
      const { entries, files, paths } = info
      tx.objectStore('projects').put({ id, title, createdAt, updatedAt: this.now(), head: batch.head, entries, files, paths, lineNames: batch.lineNames, forms: batch.forms, runs: batch.runs } satisfies ProjectMeta)
      if (converting) tx.objectStore('docs').delete(id)
    })
    if (created) put(created)
    else {
      // Reading the title here means a rename or removal at the same time is never undone.
      const get = tx.objectStore('projects').get(id) as IDBRequest<ProjectMeta | undefined>
      get.onsuccess = () => {
        if (get.result) return put(get.result)
        const old = tx.objectStore('docs').get(id) as IDBRequest<DocMeta | undefined>
        old.onsuccess = () => attempt(() => {
          if (!old.result) throw new MissingDocumentError(id)
          put(old.result, true)
        })
      }
    }
    await ok.catch((e: unknown) => { throw failure ?? e })
  }

  private putFile(tx: IDBTransaction, id: string, doc: string, { file, maxLeaf, batch }: ProjectBatch['files'][number]): void {
    for (const p of inPacks(doc, batch.nodes)) tx.objectStore('packs').put(p)
    for (const v of batch.versions) tx.objectStore('versions').put({ doc, ...v })
    tx.objectStore('files').put({ project: id, id: file, doc, maxLeaf, nextNodeId: batch.nextNodeId } satisfies FileRow)
  }

  /** A loaded project as records, to send to another thread. */
  snapshot(project: Project): ProjectSnapshot {
    const writer = this.known.get(project)
    if (!writer) throw new RangeError('this project was not loaded from this store')
    return writer.snapshot()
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
    for (const name of ['nodes', 'packs', 'versions']) {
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
   * some. Joins the small packs of many saves. Nodes written since the project was loaded
   * here are left alone: their numbers are above the ones known. Returns how many nodes went.
   */
  async prune(id: string, project: Project): Promise<number> {
    const known = this.known.get(project)
    if (!known) throw new RangeError('this project was not loaded from this store')
    const tx = this.db.transaction(['nodes', 'packs', 'files'], 'readwrite')
    const ok = finished(tx)
    const [single, packs] = [tx.objectStore('nodes'), tx.objectStore('packs')]
    let removed = 0
    const rows = tx.objectStore('files').getAll(range(id)) as IDBRequest<FileRow[]>
    rows.onsuccess = () => {
      for (const { id: file, doc } of rows.result) {
        const writer = known.stored().get(file)
        if (!writer) continue
        const live = writer.liveNodeIds()
        const seen = IDBKeyRange.bound([doc, -Infinity], [doc, writer.nextNodeId], false, true)
        const alone = single.getAll(seen) as IDBRequest<(NodeRecord & { doc: string })[]>
        const packed = packs.getAll(seen) as IDBRequest<Pack[]>
        packed.onsuccess = () => {
          const all = [...alone.result.map(({ doc: _, ...n }) => n), ...unpacked(packed.result) as NodeRecord[]]
          const kept = all.filter((n) => live.has(n.id)).sort((a, b) => a.id - b.id)
          // Only a file of which every needed node is in hand is written anew.
          if (kept.length !== live.size || (kept.length === all.length && alone.result.length === 0 && packed.result.length <= Math.max(MANY, kept.length / MOST_IN_PACK * 2))) return
          removed += all.length - kept.length
          single.delete(seen)
          packs.delete(seen)
          for (const p of inPacks(doc, kept)) packs.put(p)
        }
      }
    }
    await ok
    return removed
  }

  /** How many recoveries of this project have set records aside. */
  asideCount(id: string): Promise<number> {
    return this.old.asideCount(id)
  }

  /** What was set aside after damage, and everything stored now: the last resort. JSON. */
  async rescued(id: string): Promise<string> {
    const setAside = await this.old.quarantined(id)
    const tx = this.db.transaction(['files', 'entries', 'nodes', 'packs', 'versions'])
    const all = (s: string) => done(tx.objectStore(s).getAll(range(id)))
    const inside = (s: string) => done(tx.objectStore(s).getAll(filesOf(id)))
    const [files, entries, ...rest] = await Promise.all([all('files'), all('entries'), all('nodes'), inside('nodes'), all('packs'), inside('packs'), all('versions'), inside('versions')])
    const [nodesA, nodesB, packsA, packsB, versionsA, versionsB] = rest as [unknown[], unknown[], unknown[], unknown[], unknown[], unknown[]]
    return JSON.stringify({ setAside, stored: { files, entries, nodes: [...nodesA, ...nodesB], packs: [...packsA, ...packsB], versions: [...versionsA, ...versionsB] } })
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

export function projectInfo(project: Project): ProjectInfo {
  const files = project.files()
  return { entries: project.size, files: files.length, paths: files.slice(0, PATHS_SHOWN).map((f) => f.path) }
}
