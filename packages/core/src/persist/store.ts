/**
 * Local-first document storage in IndexedDB.
 *
 * Object stores (one database for all documents):
 *   docs      { id, title, createdAt, updatedAt, head, versions, nextNodeId, maxLeaf, preview }
 *   nodes     key [doc, id]  – rope nodes, shared between versions
 *   versions  key [doc, id]
 *   quarantine  auto key – records set aside when a damaged document was recovered
 * Keep one live History per document: two copies saving in turn would overwrite each
 * other's versions.
 *
 * Each save writes the new nodes, changed versions and the document summary in ONE
 * transaction, so a crash or an error leaves either the old state or the new one.
 */
import type { History } from '../history.ts'
import { History as HistoryClass } from '../history.ts'
import { exportHistory, headText, HistoryWriter, importHistory, loadHistory, type LoadReport, type SaveBatch } from './codec.ts'

export interface DocMeta {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  head: number
  versions: number
  nextNodeId: number
  maxLeaf: number
  /** The start of the current text, for the document list. */
  preview: string
  /** Names given to lines (branches). Missing in documents saved before lines had names. */
  lineNames?: [number, string][]
}

/** What the document list shows about a batch written by `writeBatch`. */
export interface BatchInfo {
  size: number
  maxLeaf: number
  preview: string
}

export interface SaveStats {
  nodes: number
  versions: number
}

const DB_VERSION = 1

export class MissingDocumentError extends RangeError {
  override name = 'MissingDocumentError'
  constructor(id: string) {
    super(`no document ${id}`)
  }
}

const done = <T>(req: IDBRequest<T>) => new Promise<T>((ok, fail) => {
  req.onsuccess = () => ok(req.result)
  req.onerror = () => fail(req.error)
})

const finished = (tx: IDBTransaction) => new Promise<void>((ok, fail) => {
  tx.oncomplete = () => ok()
  tx.onerror = () => fail(tx.error)
  tx.onabort = () => fail(tx.error ?? new DOMException('transaction aborted', 'AbortError'))
})

const range = (doc: string) => IDBKeyRange.bound([doc, -Infinity], [doc, Infinity])
const strip = <T extends { doc?: string }>({ doc: _d, ...rest }: T) => rest

const startOf = ({ head: { rope } }: History) => rope.slice(0, Math.min(120, rope.length))

export class DocumentStore {
  /**
   * One writer per History object, so saves are incremental. Keyed by the object, not the
   * document id: saving must never pick up a writer that belongs to another loaded copy.
   */
  private readonly writers = new WeakMap<History, HistoryWriter>()
  private readonly db: IDBDatabase
  private readonly now: () => number

  private constructor(db: IDBDatabase, now: () => number) {
    this.db = db
    this.now = now
  }

  static async open(factory: IDBFactory = indexedDB, name = 'rootline', now: () => number = Date.now): Promise<DocumentStore> {
    const req = factory.open(name, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('docs', { keyPath: 'id' })
      db.createObjectStore('nodes', { keyPath: ['doc', 'id'] })
      db.createObjectStore('versions', { keyPath: ['doc', 'id'] })
      db.createObjectStore('quarantine', { autoIncrement: true }).createIndex('doc', 'doc')
    }
    return new DocumentStore(await done(req), now)
  }

  close(): void {
    this.db.close()
  }

  async list(): Promise<DocMeta[]> {
    const docs = await done(this.db.transaction('docs').objectStore('docs').getAll() as IDBRequest<DocMeta[]>)
    return docs.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async create(title: string, text = '', maxLeaf?: number): Promise<{ id: string; history: History }> {
    const id = crypto.randomUUID()
    const history = new HistoryClass(text, maxLeaf === undefined ? {} : { maxLeaf })
    const time = this.now()
    await this.write(id, history, { title, createdAt: time })
    return { id, history }
  }

  /**
   * `onText` is always called before validation starts. It gets the current text, not yet
   * validated, or null if that cannot be read.
   */
  async load(id: string, onText?: (text: string | null, meta: DocMeta) => void): Promise<{ history: History; report: LoadReport; meta: DocMeta }> {
    const tx = this.db.transaction(['docs', 'nodes', 'versions'])
    const [meta, nodes, versions] = await Promise.all([
      done(tx.objectStore('docs').get(id) as IDBRequest<DocMeta | undefined>),
      done(tx.objectStore('nodes').getAll(range(id))),
      done(tx.objectStore('versions').getAll(range(id))),
    ])
    if (!meta) throw new MissingDocumentError(id)
    onText?.(headText({ nodes, versions, head: meta.head }), meta)
    const { history, writer, report } = loadHistory({ nodes: nodes.map(strip), versions: versions.map(strip), head: meta.head, maxLeaf: meta.maxLeaf, lineNames: meta.lineNames, nextNodeId: meta.nextNodeId })
    if (report.dropped > 0) await this.quarantine(id, history, versions, nodes)
    this.writers.set(history, writer)
    return { history, report, meta }
  }

  /**
   * After a damaged load, version ids from `kept` on will be reused by new edits, so the old
   * records must go, or they would reappear under the wrong parents. They are first copied,
   * with the node records, into the quarantine store, so nothing is destroyed silently. The
   * document's summary is corrected too: its head may be one of the versions that went.
   */
  private async quarantine(id: string, history: History, versions: unknown[], nodes: unknown[]): Promise<void> {
    const kept = history.size
    const dropped = versions.filter((v) => !(typeof v === 'object' && v !== null && (v as { id?: unknown }).id !== undefined && Number((v as { id: unknown }).id) < kept))
    const tx = this.db.transaction(['docs', 'quarantine', 'versions'], 'readwrite')
    tx.objectStore('quarantine').add({ doc: id, at: this.now(), versions: dropped, nodes })
    tx.objectStore('versions').delete(IDBKeyRange.bound([id, kept], [id, Infinity]))
    const docs = tx.objectStore('docs')
    const get = docs.get(id) as IDBRequest<DocMeta | undefined>
    get.onsuccess = () => {
      if (get.result) docs.put({ ...get.result, head: history.head.id, versions: kept, preview: startOf(history) })
    }
    await finished(tx)
  }

  /** Everything stored for a document, as it is: the last resort when it cannot be opened. */
  async rawRecords(id: string): Promise<{ nodes: unknown[]; versions: unknown[] }> {
    const tx = this.db.transaction(['nodes', 'versions'])
    const [nodes, versions] = await Promise.all([
      done(tx.objectStore('nodes').getAll(range(id))),
      done(tx.objectStore('versions').getAll(range(id))),
    ])
    return { nodes: nodes.map(strip), versions: versions.map(strip) }
  }

  /** How many recoveries of this document have set records aside. */
  asideCount(id: string): Promise<number> {
    return done(this.db.transaction('quarantine').objectStore('quarantine').index('doc').count(id))
  }

  /** Records set aside by recoveries of this document, newest last. */
  async quarantined(id: string): Promise<{ at: number; versions: unknown[]; nodes: unknown[] }[]> {
    const rows = await done(this.db.transaction('quarantine').objectStore('quarantine').index('doc').getAll(id))
    return rows.map(({ doc: _d, ...rest }) => rest)
  }

  /** Writes what changed since the last save. O(V) to find changes, plus O(new nodes). */
  save(id: string, history: History): Promise<SaveStats> {
    return this.write(id, history)
  }

  private async write(id: string, history: History, created?: { title: string; createdAt: number }): Promise<SaveStats> {
    const { writer, batch } = await this.transact(id, created, (meta) => {
      let writer = this.writers.get(history)
      if (!writer) {
        // A history this store has not seen: write it in full, with ids above any stored ones.
        writer = new HistoryWriter(history, { nodes: new Map(), nextNodeId: meta.nextNodeId, versionsStored: false })
        this.writers.set(history, writer)
      }
      const info = { size: history.size, maxLeaf: history.maxLeaf, preview: startOf(history) }
      return { writer, batch: writer.collect(), info }
    })
    writer.confirm(batch)
    return { nodes: batch.nodes.length, versions: batch.versions.length }
  }

  /**
   * Writes a batch collected elsewhere, by a writer that started from `snapshot`. Confirm the
   * batch on that writer once this resolves.
   */
  async writeBatch(id: string, batch: SaveBatch, info: BatchInfo): Promise<void> {
    await this.transact(id, undefined, () => ({ batch, info }))
  }

  /** A loaded history as records, to send to another thread. */
  snapshot(history: History): SaveBatch {
    const writer = this.writers.get(history)
    if (!writer) throw new RangeError('this history was not loaded from this store')
    return writer.snapshot()
  }

  /**
   * One transaction reads the document's current summary and writes the batch. Reading it in
   * the same transaction means a rename or removal happening at the same time is never undone.
   * `created` is given only for a new document.
   */
  private async transact<T extends { batch: SaveBatch; info: BatchInfo }>(
    id: string, created: { title: string; createdAt: number } | undefined, make: (meta: { nextNodeId: number }) => T,
  ): Promise<T> {
    const tx = this.db.transaction(['docs', 'nodes', 'versions'], 'readwrite')
    const ok = finished(tx)
    const docs = tx.objectStore('docs')
    let made: T | undefined
    let failure: unknown

    const putAll = (meta: Pick<DocMeta, 'title' | 'createdAt' | 'nextNodeId'>) => {
      made = make(meta)
      const { batch, info } = made
      const nodes = tx.objectStore('nodes')
      const versions = tx.objectStore('versions')
      for (const n of batch.nodes) nodes.put({ doc: id, ...n })
      for (const v of batch.versions) versions.put({ doc: id, ...v })
      const doc: DocMeta = {
        id, title: meta.title, createdAt: meta.createdAt, updatedAt: this.now(), head: batch.head,
        versions: info.size, nextNodeId: batch.nextNodeId, lineNames: batch.lineNames, maxLeaf: info.maxLeaf, preview: info.preview,
      }
      docs.put(doc)
    }
    const attempt = (step: () => void) => {
      try {
        step()
      } catch (e) {
        failure = e
        tx.abort()
      }
    }

    if (created) attempt(() => putAll({ ...created, nextNodeId: 0 }))
    else {
      const get = docs.get(id) as IDBRequest<DocMeta | undefined>
      get.onsuccess = () => attempt(() => {
        if (!get.result) throw new MissingDocumentError(id)
        putAll(get.result)
      })
    }
    await ok.catch((e: unknown) => { throw failure ?? e })
    return made!
  }

  // Follow-up requests are issued from success callbacks, never after an `await`: some
  // browsers commit a transaction as soon as control returns to the event loop.

  async rename(id: string, title: string): Promise<void> {
    const tx = this.db.transaction('docs', 'readwrite')
    const docs = tx.objectStore('docs')
    let found = false
    const get = docs.get(id) as IDBRequest<DocMeta | undefined>
    get.onsuccess = () => {
      if (!get.result) return
      found = true
      docs.put({ ...get.result, title })
    }
    await finished(tx)
    if (!found) throw new MissingDocumentError(id)
  }

  async remove(id: string): Promise<void> {
    const tx = this.db.transaction(['docs', 'nodes', 'versions', 'quarantine'], 'readwrite')
    const q = tx.objectStore('quarantine')
    const keys = q.index('doc').getAllKeys(id)
    keys.onsuccess = () => { for (const key of keys.result) q.delete(key) }
    tx.objectStore('docs').delete(id)
    tx.objectStore('nodes').delete(range(id))
    tx.objectStore('versions').delete(range(id))
    await finished(tx)
  }

  /**
   * Deletes stored nodes that no version uses any more. They appear when a version is saved
   * while still open and then saved again with a newer root. Returns how many were removed.
   */
  async compact(id: string): Promise<number> {
    return this.prune(id, (await this.load(id)).history)
  }

  /**
   * `compact` for a document that is already loaded as `history`. Nodes written since then
   * are left alone: ids only go up and are never reused, so they are all above the ones seen.
   */
  async prune(id: string, history: History): Promise<number> {
    const writer = this.writers.get(history)
    if (!writer) throw new RangeError('this history was not loaded from this store')
    const live = writer.liveNodeIds()
    const tx = this.db.transaction('nodes', 'readwrite')
    const store = tx.objectStore('nodes')
    let removed = 0
    const keys = store.getAllKeys(IDBKeyRange.bound([id, -Infinity], [id, writer.nextNodeId], false, true))
    keys.onsuccess = () => {
      for (const key of keys.result) {
        if (!live.has((key as [string, number])[1])) {
          store.delete(key)
          removed++
        }
      }
    }
    await finished(tx)
    return removed
  }

  async exportJson(id: string): Promise<string> {
    const { history, meta } = await this.load(id)
    return exportHistory(history, meta.title)
  }

  async importJson(json: string): Promise<{ id: string; report: LoadReport }> {
    const { history, report, title } = importHistory(json)
    const id = crypto.randomUUID()
    await this.write(id, history, { title, createdAt: this.now() })
    return { id, report }
  }
}
