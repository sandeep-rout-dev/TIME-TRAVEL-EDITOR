/**
 * One open document: loads it in pieces, keeps its History live on the page, saves changes,
 * and makes sure only one window writes to it.
 */
import { type CoalesceOptions, type DocMeta, History, HistoryAssembler, type HistoryWriter, type LoadReport } from '@rootline/core'
import { documentInfo, storeNew } from './app.ts'
import { isError, type Storage } from './protocol.ts'

export type SaveState = 'saving' | 'saved' | 'failed' | 'deleted'
export type Phase = 'loading' | 'ready' | 'locked' | 'missing' | 'unreadable' | 'blocked'

export interface SessionView {
  phase: Phase
  meta: DocMeta | null
  /** The current text while the rest is loading. */
  previewText: string
  save: SaveState
  report: LoadReport | null
  /** How many times damaged versions have been set aside, now or earlier. */
  aside: number
  /** Why the document could not be opened or saved. */
  problem: string
  /** While locked: the other window has closed, so this one may take over. */
  available: boolean
  /** Goes up with every change to the history. */
  revision: number
}

interface Page {
  window: EventTarget
  document: EventTarget & { visibilityState: string }
}

const QUIET = 500
const LONGEST = 3000
const FIRST_RETRY = 2000
const LAST_RETRY = 60_000
const SLICE = 8
/** Long enough for the same window to let go of a document it has just closed. */
const LOCK_PATIENCE = 400

const rest = () => new Promise<void>((ok) => setTimeout(ok, 0))

export class DocSession {
  /** Replaced when the document finishes loading; use it only when ready or locked. */
  history = new History()
  readonly id: string
  private readonly storage: Storage
  private readonly page: Page
  private readonly coalesce: CoalesceOptions
  private readonly listeners = new Set<() => void>()
  private readonly end = new AbortController()
  private view: SessionView = { phase: 'loading', meta: null, previewText: '', save: 'saved', report: null, aside: 0, problem: '', available: false, revision: 0 }
  private writer: HistoryWriter | null = null
  private releaseLock: () => void = () => {}
  private dirty = false
  private dirtySince = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private writing: Promise<void> | null = null
  private failures = 0
  /** The user has left; end as soon as everything is saved. */
  private leaving = false
  private finished: () => void = () => {}
  /** Resolves when the session has let go of the document. */
  readonly ended = new Promise<void>((ok) => { this.finished = ok })

  private constructor(storage: Storage, id: string, page: Page, coalesce: CoalesceOptions) {
    this.coalesce = coalesce
    this.storage = storage
    this.id = id
    this.page = page
    const { signal } = this.end
    page.document.addEventListener('visibilitychange', () => { if (page.document.visibilityState === 'hidden') void this.flush() }, { signal })
    page.window.addEventListener('beforeunload', (e) => {
      if (!this.dirty && !this.writing) return
      void this.flush()
      e.preventDefault()
    }, { signal })
    signal.addEventListener('abort', storage.onRestart(() => { setTimeout(() => void this.retry(), 0) }))
  }

  static open(storage: Storage, id: string, { page = { window, document }, coalesce = {} }: { page?: Page; coalesce?: CoalesceOptions } = {}): DocSession {
    const s = new DocSession(storage, id, page, coalesce)
    void s.start()
    return s
  }

  getView = (): SessionView => this.view

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private set(change: Partial<SessionView>): void {
    this.view = { ...this.view, ...change }
    for (const fn of this.listeners) fn()
  }

  // ------------------------------------------------------------ opening

  private async start(): Promise<void> {
    const mine = await this.lock(AbortSignal.any([this.end.signal, AbortSignal.timeout(LOCK_PATIENCE)]))
    if (this.end.signal.aborted) return this.releaseLock()
    await this.load(mine ? 'ready' : 'locked')
    if (!mine && !this.end.signal.aborted && this.view.phase === 'locked') {
      if (await this.lock(this.end.signal)) this.set({ available: true })
    }
  }

  /** Resolves true once this window holds the document, false if the signal ends the wait. */
  private lock(signal: AbortSignal): Promise<boolean> {
    if (!navigator.locks) return Promise.resolve(true)
    return new Promise((got) => {
      navigator.locks.request(`rootline:${this.id}`, { signal }, () => new Promise<void>((release) => {
        this.releaseLock = release
        got(true)
      })).catch(() => got(false))
    })
  }

  private async load(then: 'ready' | 'locked', again = true): Promise<void> {
    let pieces: HistoryAssembler | undefined
    let busy = Promise.resolve()
    /** Builds records in short slices, so the page stays responsive however long the document is. */
    const build = <T>(records: T[], add: (a: HistoryAssembler, r: T[]) => void) => {
      busy = busy.then(async () => {
        let since = performance.now()
        for (let i = 0; i < records.length; i += 100) {
          add(pieces!, records.slice(i, i + 100))
          if (performance.now() - since > SLICE) {
            await rest()
            since = performance.now()
          }
        }
        await rest()
      })
      busy.catch(() => { /* reported below */ })
    }
    try {
      const r = await this.storage.open(this.id, {
        text: (previewText, meta) => {
          pieces = new HistoryAssembler(meta.maxLeaf)
          this.set({ previewText: previewText ?? '', meta })
        },
        nodes: (n) => build(n, (a, x) => a.addNodes(x)),
        versions: (v) => build(v, (a, x) => a.putVersions(x)),
      })
      await busy
      if (this.end.signal.aborted) return
      const done = pieces!.finish(r.head, r.nextNodeId, r.lineNames)
      done.history.configure(this.coalesce)
      this.history = done.history
      this.writer = done.writer
      this.set({ phase: then, meta: r.meta, report: r.report, aside: r.aside, previewText: '', save: 'saved', revision: this.view.revision + 1 })
    } catch (e) {
      if (this.end.signal.aborted) return
      const problem = e instanceof Error ? e.message : String(e)
      if (isError(e, 'MissingDocumentError')) this.set({ phase: 'missing', problem })
      else if (isError(e, 'CorruptDocumentError')) this.set({ phase: 'unreadable', problem })
      else if (again && !isError(e, 'StorageBlockedError')) await this.load(then, false)
      else this.set({ phase: 'blocked', problem })
    }
  }

  /** After the other window has closed: loads the newest text and starts writing. */
  takeOver(): void {
    if (this.view.phase !== 'locked' || !this.view.available) return
    this.set({ phase: 'loading', available: false })
    void this.load('ready')
  }

  // ------------------------------------------------------------ saving

  /** Call after every change to the history: an edit, a jump, a bookmark or a name. */
  changed(): void {
    if (this.view.phase !== 'ready') return this.set({ revision: this.view.revision + 1 })
    if (!this.dirty) this.dirtySince = performance.now()
    this.dirty = true
    const { save } = this.view
    this.set({ revision: this.view.revision + 1, save: save === 'saved' ? 'saving' : save })
    if (save === 'failed' || save === 'deleted') return // retries have their own pace
    this.plan(Math.max(0, Math.min(QUIET, this.dirtySince + LONGEST - performance.now())))
  }

  private plan(wait: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), wait)
  }

  /** Saves everything now. Resolves when it is stored, or when storing has failed. */
  async flush(): Promise<void> {
    clearTimeout(this.timer)
    if (!this.writer || this.view.phase !== 'ready' || this.view.save === 'deleted') return
    this.writing ??= this.writeAll().finally(() => { this.writing = null })
    return this.writing
  }

  retry(): Promise<void> {
    return this.flush()
  }

  private async writeAll(): Promise<void> {
    const writer = this.writer!
    while (this.dirty) {
      this.dirty = false
      const batch = writer.collect()
      try {
        await this.storage.write(this.id, batch, documentInfo(this.history))
        writer.confirm(batch)
        this.failures = 0
        this.dirtySince = performance.now()
      } catch (e) {
        this.dirty = true
        const gone = isError(e, 'MissingDocumentError')
        this.set({ save: gone ? 'deleted' : 'failed', problem: e instanceof Error ? e.message : String(e) })
        if (!gone) this.plan(Math.min(LAST_RETRY, FIRST_RETRY * 2 ** this.failures++))
        return
      }
    }
    this.set({ save: 'saved', problem: '' })
    if (this.leaving) this.finish()
  }

  async rename(title: string): Promise<void> {
    await this.storage.rename(this.id, title)
    if (this.view.meta) this.set({ meta: { ...this.view.meta, title } })
  }

  /** Stores the whole history as a new document and returns its id. */
  async saveAsCopy(title: string): Promise<string> {
    const id = await storeNew(this.storage, title, this.history)
    if (this.view.save === 'deleted') this.discard() // the work is safe now
    return id
  }

  /**
   * Call when the user leaves. With everything saved, the session ends. Otherwise it stays
   * alive, holding the document and trying to save, until it succeeds or `discard` is called.
   */
  async close(): Promise<void> {
    if (this.end.signal.aborted) return
    this.leaving = true
    await this.flush()
    if (this.leaving && !this.dirty) this.finish()
  }

  /** The user has come back before the session ended. */
  resume(): void {
    this.leaving = false
  }

  /** Ends the session, giving up anything unsaved. */
  discard(): void {
    this.dirty = false
    this.finish()
  }

  private finish(): void {
    if (this.end.signal.aborted) return
    clearTimeout(this.timer)
    this.end.abort()
    this.releaseLock()
    this.finished()
  }
}
