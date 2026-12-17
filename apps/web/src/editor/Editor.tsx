import { useEffect, useRef } from 'react'
import type { EditorSession } from '../engine/memory.ts'
import { EditorLink } from './link.ts'

/** The writing area. Fills its parent and scrolls inside it, so nothing around it ever moves. */
export function Editor({ session, phase, early, autoFocus = true, onLink, onShown }: {
  session: EditorSession
  phase: string
  /** The current text, available before the history is. */
  early: string
  /** Whether to take the focus once there is something to edit. */
  autoFocus?: boolean
  onLink(link: EditorLink | null): void
  onShown(id: number): void
}) {
  const box = useRef<HTMLDivElement>(null)
  const link = useRef<EditorLink | null>(null)
  const shown = useRef(onShown)
  shown.current = onShown

  useEffect(() => {
    const l = new EditorLink(box.current!, session, { shown: (id) => shown.current(id) })
    link.current = l
    onLink(l)
    return () => {
      link.current = null
      onLink(null)
      l.destroy()
    }
  }, [session, onLink])

  useEffect(() => {
    if (phase === 'loading' && early) link.current!.attachText(early)
  }, [session, phase, early])

  useEffect(() => {
    if (phase !== 'ready' && phase !== 'locked') return
    link.current!.attach()
    if (phase === 'ready' && autoFocus) link.current!.focus()
  }, [session, phase, autoFocus])

  return <div ref={box} className="editor h-full min-h-0" />
}
