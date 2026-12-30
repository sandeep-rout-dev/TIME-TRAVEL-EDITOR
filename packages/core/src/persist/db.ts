/**
 * The database, shared by documents and projects.
 *
 *   docs        { id, … }        – one text each, as Rootline 1.0 wrote them
 *   nodes       key [doc, id]    – rope nodes, shared between versions
 *   versions    key [doc, id]
 *   quarantine  auto key         – records set aside when something damaged was recovered
 * Since version 2:
 *   projects    { id, … }        – one per project
 *   files       key [project, id] – which `doc` holds a file's nodes and versions
 *   entries     key [project, id] – the project's history
 * Since version 3:
 *   packs       key [doc, first] – the nodes that one save added to a file, together. Thousands
 *                 of small records are slow to read. Nodes written singly before are still read.
 *
 * An upgrade only ever adds stores, so what older versions wrote stays as it is.
 */
const DB_VERSION = 3

export class StorageBlockedError extends Error {
  override name = 'StorageBlockedError'
}

export const done = <T>(req: IDBRequest<T>) => new Promise<T>((ok, fail) => {
  req.onsuccess = () => ok(req.result)
  req.onerror = () => fail(req.error)
})

export const finished = (tx: IDBTransaction) => new Promise<void>((ok, fail) => {
  tx.oncomplete = () => ok()
  tx.onerror = () => fail(tx.error)
  tx.onabort = () => fail(tx.error ?? new DOMException('transaction aborted', 'AbortError'))
})

/** Every record of one document or project. */
export const range = (owner: string) => IDBKeyRange.bound([owner, -Infinity], [owner, Infinity])

/**
 * `patience`: how long to wait for an answer, in milliseconds. A tab with an older version
 * blocks the upgrade, and only the first page that asks is told so; the next ones wait in
 * line behind it without hearing anything.
 */
export function openDatabase(factory: IDBFactory, name: string, patience = 15_000): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = factory.open(name, DB_VERSION)
    let gaveUp = false
    const giveUp = (why: string) => {
      gaveUp = true
      clearTimeout(timer)
      fail(new StorageBlockedError(why))
    }
    const timer = setTimeout(() => giveUp('the storage did not answer. If this site is open in another tab, close that tab, then reload this page'), patience)
    req.onupgradeneeded = ({ oldVersion }) => {
      const db = req.result
      if (oldVersion < 1) {
        db.createObjectStore('docs', { keyPath: 'id' })
        db.createObjectStore('nodes', { keyPath: ['doc', 'id'] })
        db.createObjectStore('versions', { keyPath: ['doc', 'id'] })
        db.createObjectStore('quarantine', { autoIncrement: true }).createIndex('doc', 'doc')
      }
      if (oldVersion < 2) {
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('files', { keyPath: ['project', 'id'] })
        db.createObjectStore('entries', { keyPath: ['project', 'id'] })
      }
      if (oldVersion < 3) db.createObjectStore('packs', { keyPath: ['doc', 'first'] })
    }
    req.onblocked = () => giveUp('an older version of this site is open in another tab. Close that tab, then reload this page')
    req.onerror = () => {
      clearTimeout(timer)
      fail(req.error)
    }
    req.onsuccess = () => {
      clearTimeout(timer)
      if (gaveUp) req.result.close()
      else ok(req.result)
    }
  })
}
