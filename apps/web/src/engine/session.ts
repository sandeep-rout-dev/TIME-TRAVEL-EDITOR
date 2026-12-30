/**
 * One open document or project: loads it, keeps it live on the page, saves changes, and makes
 * sure only one window writes to it.
 */
import { type CoalesceOptions, type DocMeta, History, type LoadReport, type SaveBatch } from '@rootline/core'
import { documentInfo, storeNew } from './app.ts'
import { isError, type Storage } from './protocol.ts'
import { readDocument } from './read.ts'

export type SaveState = 'saving' | 'saved' | 'failed' | 'deleted'
export type Phase = 'loading' | 'ready' | 'locked' | 'missing' | 'unreadable' | 'blocked'

export interface View<Meta, Report> {
  phase: Phase
  meta: Meta | null
  /** The current text while the rest is loading. */
  previewText: string
  save: SaveState
  report: Report | null
  /** How many times damaged versions have been set aside, now or earlier. */
  aside: number
  /** Why the document could not be opened or saved. */
  problem: string
  /** While locked: the other window has closed, so this one may take over. */
  available: boolean
  /** Goes up with every change to the history. */
  revision: number
}

export type SessionView = View<DocMeta, LoadReport>

export interface Page {
  window: EventTarget
  document: EventTarget & { visibilityState: string }
}

const QUIET = 500
const LONGEST = 3000
const FIRST_RETRY = 2000
const LAST_RETRY = 60_000
/** Long enough for the same window to let go of a document it has just closed. */
const LOCK_PATIENCE = 400

/** What a session keeps besides the content: how to read it, and how to write what changed. */
export interface Read<Content, Batch, Meta, Report> {
  content: Content
  writer: { collect(): Batch; confirm(batch: Batch): void }
  meta: Meta
  report: Report
  aside: number
}

/** Loading, saving and locking, whatever is kept. */
export abstract class LiveSession<Content, Batch, Meta extends { title: string }, Report> {
  /** Replaced when loading has finished; use it only when ready or locked. */
  protected content: Content
  readonly id: string
  private readonly page: Page
  private readonly listeners = new Set<() => void>()
  private readonly end = new AbortController()
  private view: View<Meta, Report> = { phase: 'loading', meta: null, previewText: '', save: 'saved', report: null, aside: 0, problem: '', available: false, revision: 0 }
  private writer: Read<Content, Batch, Meta, Report>['writer'] | null = null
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

  protected constructor(empty: Content, onRestart: Storage['onRestart'], id: string, page: Page) {
    this.content = empty
    this.id = id
    this.page = page
    const { signal } = this.end
    page.document.addEventListener('visibilitychange', () => { if (page.document.visibilityState === 'hidden') void this.flush() }, { signal })
    page.window.addEventListener('beforeunload', (e) => {
      if (!this.dirty && !this.writing) return
      void this.flush()
      e.preventDefault()
    }, { signal })
    signal.addEventListener('abort', onRestart(() => { setTimeout(() => void this.retry(), 0) }))
  }

  /** Reads everything. `early` may get the current text before the rest is there. */
  protected abstract read(early: (text: string | null, meta: Meta) => void): Promise<Read<Content, Batch, Meta, Report>>
  protected abstract write(batch: Batch): Promise<void>
  protected abstract storeTitle(title: string): Promise<void>
  protected abstract storeCopy(title: string): Promise<string>

  getView = (): View<Meta, Report> => this.view

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private set(change: Partial<View<Meta, Report>>): void {
    this.view = { ...this.view, ...change }
    for (const fn of this.listeners) fn()
  }

  // ------------------------------------------------------------ opening

  protected async start(): Promise<void> {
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
    try {
      const r = await this.read((previewText, meta) => this.set({ previewText: previewText ?? '', meta }))
      if (this.end.signal.aborted) return
      this.content = r.content
      this.writer = r.writer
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
        await this.write(batch)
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
    await this.storeTitle(title)
    if (this.view.meta) this.set({ meta: { ...this.view.meta, title } })
  }

  /** Stores everything as a new document and returns its id. */
  async saveAsCopy(title: string): Promise<string> {
    const id = await this.storeCopy(title)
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

/** An open text with its history. */
export class DocSession extends LiveSession<History, SaveBatch, DocMeta, LoadReport> {
  private readonly storage: Storage
  private readonly coalesce: CoalesceOptions

  private constructor(storage: Storage, id: string, page: Page, coalesce: CoalesceOptions) {
    super(new History(), storage.onRestart, id, page)
    this.storage = storage
    this.coalesce = coalesce
  }

  static open(storage: Storage, id: string, { page = { window, document }, coalesce = {} }: { page?: Page; coalesce?: CoalesceOptions } = {}): DocSession {
    const s = new DocSession(storage, id, page, coalesce)
    void s.start()
    return s
  }

  get history(): History {
    return this.content
  }

  protected async read(early: (text: string | null, meta: DocMeta) => void) {
    const { history, ...r } = await readDocument(this.storage, this.id, early)
    history.configure(this.coalesce)
    return { ...r, content: history }
  }

  protected write(batch: SaveBatch): Promise<void> {
    return this.storage.write(this.id, batch, documentInfo(this.history))
  }

  protected storeTitle(title: string): Promise<void> {
    return this.storage.rename(this.id, title)
  }

  protected storeCopy(title: string): Promise<string> {
    return storeNew(this.storage, title, this.history)
  }
}
