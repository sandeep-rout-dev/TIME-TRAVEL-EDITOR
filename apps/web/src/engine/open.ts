/**
 * The documents this page has open. One that still holds unsaved writing stays open after the
 * user leaves it, so it keeps trying to save and can be returned to.
 */
import { useSyncExternalStore } from 'react'
import { storage } from './app.ts'
import { DocSession, type SaveState } from './session.ts'

export interface Unsaved { id: string; title: string; save: SaveState; problem: string; session: DocSession }

const sessions = new Map<string, { session: DocSession; left: boolean }>()
const listeners = new Set<() => void>()
let unsaved: Unsaved[] = []

function update(): void {
  const next = [...sessions.values()].flatMap(({ session, left }): Unsaved[] => {
    const { save, meta, problem } = session.getView()
    return left && (save === 'failed' || save === 'deleted') ? [{ id: session.id, title: meta?.title ?? 'Untitled', save, problem, session }] : []
  })
  if (JSON.stringify(next, ['id', 'title', 'save', 'problem']) === JSON.stringify(unsaved, ['id', 'title', 'save', 'problem'])) return
  unsaved = next
  for (const fn of listeners) fn()
}

export function enter(id: string, pauseMs: number): DocSession {
  const open = sessions.get(id)
  if (open) {
    open.left = false
    open.session.resume()
    update()
    return open.session
  }
  const session = DocSession.open(storage(), id, { coalesce: { pauseMs } })
  sessions.set(id, { session, left: false })
  session.subscribe(update)
  void session.ended.then(() => {
    if (sessions.get(id)?.session === session) sessions.delete(id)
    update()
    for (const fn of listeners) fn() // the list may show older details
  })
  return session
}

export function leave(session: DocSession): void {
  const open = sessions.get(session.id)
  if (open?.session === session) open.left = true
  void session.close()
  update()
}

let unfinished = false

/** Work that is not part of any history yet, such as a merge with some conflicts settled. */
export const setUnfinished = (yes: boolean) => { unfinished = yes }
export const isUnfinished = () => unfinished
addEventListener('beforeunload', (e) => { if (unfinished) e.preventDefault() })

/** Saves everything still open. True if nothing is left that exists only in this tab. */
export async function saveAll(): Promise<boolean> {
  const open = [...sessions.values()].map((s) => s.session)
  await Promise.all(open.map((s) => s.flush()))
  return open.every((s) => s.getView().phase !== 'ready' || s.getView().save === 'saved')
}

/** Documents that were left with writing that could not be saved. */
export const useUnsaved = () => useSyncExternalStore((fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}, () => unsaved)

export function onDocumentsChanged(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
