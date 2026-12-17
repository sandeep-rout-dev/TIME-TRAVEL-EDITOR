/**
 * The service worker: keeps every file of one build, so the site opens without a connection.
 * The build puts in the name of the store and the list of files.
 */
import { answer, outdated } from './answer.ts'

/** The few parts of the service worker's world used here. TypeScript's own list clashes with the page's. */
interface Later extends Event { waitUntil(p: Promise<unknown>): void }
interface Asked extends Later { request: Request; respondWith(r: Promise<Response>): void }
declare const self: {
  addEventListener(type: 'install' | 'activate', on: (e: Later) => void): void
  addEventListener(type: 'fetch', on: (e: Asked) => void): void
  addEventListener(type: 'message', on: (e: MessageEvent) => void): void
  skipWaiting(): Promise<void>
  clients: { claim(): Promise<void> }
  location: Location
}
declare const __STORE__: string
declare const __FILES__: string[]

const STORE = __STORE__
const FILES = __FILES__
const known = new Set(FILES)
/** How long a page may take before the stored one is shown. */
const PATIENCE = 2000

self.addEventListener('install', (e) => {
  // Past the browser's own cache, which could still hold the files of another build.
  e.waitUntil(caches.open(STORE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))))
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const name of outdated(await caches.keys(), STORE)) await caches.delete(name)
    await self.clients.claim()
  })())
})

self.addEventListener('message', (e) => { if (e.data === 'take over') void self.skipWaiting() })

self.addEventListener('fetch', (e) => {
  const { request: r } = e
  const a = answer({ method: r.method, url: r.url, page: r.mode === 'navigate' }, self.location.origin, known)
  if (!a) {
    // A tab of the build before this one may still ask for its own files.
    if (r.method === 'GET' && new URL(r.url).origin === self.location.origin && r.mode !== 'navigate') e.respondWith(caches.match(r).then((c) => c ?? fetch(r)))
    return
  }
  const stored = async () => (await (await caches.open(STORE)).match(a.file)) ?? fetch(r)
  e.respondWith(a.from === 'store' ? stored() : fresh(r).catch(stored))
})

async function fresh(r: Request): Promise<Response> {
  const response = await fetch(r, { signal: AbortSignal.timeout(PATIENCE) })
  if (response.status >= 500) throw new Error('the server has a problem')
  return response
}
