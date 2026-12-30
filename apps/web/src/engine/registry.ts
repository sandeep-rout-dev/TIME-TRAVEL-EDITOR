/**
 * The documents or projects this page has open. One that still holds unsaved writing stays open after the
 * user leaves it, so it keeps trying to save and can be returned to.
 */
import { useSyncExternalStore } from 'react'
import type { SaveState, View } from './session.ts'

/** The part of a session that matters here, for documents and projects alike. */
export interface Kept {
  readonly id: string
  readonly ended: Promise<void>
  getView(): Pick<View<{ title: string }, unknown>, 'phase' | 'save' | 'meta' | 'problem'>
  subscribe(fn: () => void): () => void
  resume(): void
  close(): Promise<void>
  flush(): Promise<void>
  discard(): void
  saveAsCopy(title: string): Promise<string>
}

export interface Unsaved { id: string; title: string; save: SaveState; problem: string; session: Kept }

const sessions = new Map<string, { session: Kept; left: boolean }>()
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

export function enterAs<S extends Kept>(id: string, start: () => S): S {
  const open = sessions.get(id)
  if (open) {
    open.left = false
    open.session.resume()
    update()
    return open.session as S
  }
  const session = start()
  sessions.set(id, { session, left: false })
  session.subscribe(update)
  void session.ended.then(() => {
    if (sessions.get(id)?.session === session) sessions.delete(id)
    update()
    for (const fn of listeners) fn() // the list may show older details
  })
  return session
}

export function leave(session: Kept): void {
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
