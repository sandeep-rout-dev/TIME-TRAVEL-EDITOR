import type { EditorView } from '@codemirror/view'

/**
 * Runs an action now, or just after a word being composed has been finished: changing the
 * text under an input method would lose or double the word. Only the newest request counts.
 */
export class Settled {
  private pending: (() => void) | null = null
  private gone = false
  private readonly view: () => EditorView

  constructor(view: () => EditorView) {
    this.view = view
  }

  run(act: () => void): void {
    if (this.gone) return
    if (this.pending) {
      this.pending = act
      return
    }
    const view = this.view()
    if (!view.composing && !view.compositionStarted) return act()
    this.pending = act
    const run = () => {
      const newest = this.pending
      this.pending = null
      newest?.()
    }
    // CodeMirror reads the final text shortly after the event.
    view.contentDOM.addEventListener('compositionend', () => setTimeout(run, 80), { once: true })
    setTimeout(run, 500)
    view.contentDOM.blur() // asks the input method to finish
  }

  stop(): void {
    this.pending = null
    this.gone = true
  }
}
