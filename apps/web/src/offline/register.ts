/** Starts the service worker, and notices when a newer build of the site is ready. */
const HOUR = 3_600_000

/** `waiting`: downloaded, and in use after a reload. `replaced`: another tab has already switched. */
export interface Update { kind: 'none' | 'waiting' | 'replaced' }

let state: Update = { kind: 'none' }
let registration: ServiceWorkerRegistration | undefined
let asked = false
const listeners = new Set<() => void>()
/** Always a new object, so each update is news even if the one before was put off. */
const set = (kind: Update['kind']) => {
  state = { kind }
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
  if (state.kind === 'waiting' && registration?.waiting) registration.waiting.postMessage('take over') // then `controllerchange` reloads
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
    if (!registration) return // blocked without an error, as some tools do
    const look = (w: ServiceWorker | null) => {
      // Only a worker that comes after another one is an update. Safari can report the very first one
      // as merely installed when it is already in charge.
      const { active } = registration!
      const update = active !== null && active !== w
      const ready = () => { if (update && w?.state === 'installed' && sw.controller) set('waiting') }
      ready()
      w?.addEventListener('statechange', ready)
    }
    look(registration.waiting)
    look(registration.installing)
    registration.addEventListener('updatefound', () => look(registration!.installing))
    let last = Date.now()
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < HOUR) return
      last = Date.now()
      void registration!.update().catch(() => { /* offline */ })
    }
    document.addEventListener('visibilitychange', check)
    setInterval(check, HOUR / 4) // for a tab that stays in view for days
  }
  if (document.readyState === 'complete') void start()
  else addEventListener('load', () => void start())
}
