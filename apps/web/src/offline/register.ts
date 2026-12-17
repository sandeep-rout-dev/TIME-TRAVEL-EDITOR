/** Starts the service worker, and notices when a newer build of the site is ready. */
const HOUR = 3_600_000

/** `waiting`: downloaded, and in use after a reload. `replaced`: another tab has already switched. */
export type Update = 'none' | 'waiting' | 'replaced'

let state: Update = 'none'
let registration: ServiceWorkerRegistration | undefined
let asked = false
const listeners = new Set<() => void>()
const set = (next: Update) => {
  state = next
  for (const fn of listeners) fn()
}

export const getUpdate = () => state
export function onUpdate(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Loads the newer build. Call only when nothing is left to save. */
export function switchNow(): void {
  asked = true
  if (state === 'waiting' && registration?.waiting) registration.waiting.postMessage('take over') // then `controllerchange` reloads
  else location.reload()
}

export function startOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  let controlled = sw.controller !== null
  sw.addEventListener('controllerchange', () => {
    if (asked) return location.reload()
    if (controlled) set('replaced')
    controlled = true // the first worker taking charge is not an update
  })
  const start = async () => {
    try {
      registration = await sw.register('/sw.js', { updateViaCache: 'none' })
    } catch {
      return // the site works without it, only not offline
    }
    const look = (w: ServiceWorker | null) => {
      const ready = () => { if (w?.state === 'installed' && sw.controller) set('waiting') }
      ready()
      w?.addEventListener('statechange', ready)
    }
    look(registration.waiting)
    look(registration.installing)
    registration.addEventListener('updatefound', () => look(registration!.installing))
    let last = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < HOUR) return
      last = Date.now()
      void registration!.update().catch(() => { /* offline */ })
    })
  }
  if (document.readyState === 'complete') void start()
  else addEventListener('load', () => void start())
}
