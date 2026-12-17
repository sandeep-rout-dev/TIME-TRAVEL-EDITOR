/** A history that lives only in this tab, with the same face as a stored document. */
import type { History } from '@rootline/core'

/** What the editor needs to know about the document it shows. */
export interface EditorSession {
  readonly history: History
  getView(): { phase: string; previewText: string }
  /** Call after every change to the history. */
  changed(): void
}

export class MemorySession implements EditorSession {
  readonly history: History
  private view = { phase: 'ready', previewText: '', revision: 0 }
  private readonly listeners = new Set<() => void>()

  constructor(history: History) {
    this.history = history
  }

  getView = () => this.view

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  changed(): void {
    this.view = { ...this.view, revision: this.view.revision + 1 }
    for (const fn of this.listeners) fn()
  }
}
