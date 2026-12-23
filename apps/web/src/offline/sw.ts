/**
 * The service worker: keeps every file of one build, so the site opens without a connection.
 * The build puts in the name of the store and the list of files.
 */
import { answer, outdated } from './answer.ts'
import { addressOf } from './pages.ts'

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
/**
 * While storing a build: how long nothing at all may arrive before the files still missing are asked
 * for again. Some requests are never answered. A slow line is fine: as long as any file is coming
 * in, the others wait their turn.
 */
const SILENCE = 15_000
let heard = 0
/** When a file that isn't stored has no answer after this long, it is asked for a second time as well. */
const SECOND = 6000
/** How long a page may take before the stored one is shown. */
const PATIENCE = 2000

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // Everything is fetched before anything is stored, so a failed download leaves no trace.
    const files = await Promise.all(FILES.map((f) => patiently(() => download(f))))
    await caches.delete(STORE) // made anew, so that the order of the stores is their age
    const store = await caches.open(STORE)
    await Promise.all(FILES.map((f, i) => store.put(f, files[i]!)))
  })())
})

/** Tries again after 1 and after 3 seconds, so that one lost request doesn't cost the whole copy. */
async function patiently<T>(act: () => Promise<T>): Promise<T> {
  for (const wait of [1000, 3000]) {
    try { return await act() } catch { await new Promise((ok) => setTimeout(ok, wait)) }
  }
  return act()
}

async function download(file: string): Promise<Response> {
  const page = file.endsWith('.html')
  const giveUp = new AbortController()
  heard = Date.now()
  const watch = setInterval(() => { if (Date.now() - heard > SILENCE) giveUp.abort() }, 1000)
  try {
    // Past the browser's own cache, which could still hold the files of another build.
    const r = await fetch(page ? addressOf(file) : file, { cache: 'reload', signal: giveUp.signal })
    if (!r.ok && !(file === '/404.html' && r.status === 404)) throw new Error(`${file}: ${r.status}`)
    const parts: BlobPart[] = []
    const reader = r.body?.getReader()
    for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
      heard = Date.now()
      parts.push(part.value)
    }
    return again(r, new Blob(parts))
  } finally {
    clearInterval(watch)
  }
}

/** The same answer with all of its body here, and no memory of redirects, which pages may not have. */
const whole = async (r: Response) => again(r, await r.blob())
const again = (r: Response, body: Blob) => new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers })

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
    if (r.method === 'GET' && new URL(r.url).origin === self.location.origin && r.mode !== 'navigate') e.respondWith(caches.match(r).then((c) => c ?? unknown(r)))
    return
  }
  const stored = async () => (await (await caches.open(STORE)).match(a.file)) ?? fetch(r)
  e.respondWith(a.from === 'store' ? stored() : fresh(r).catch(stored))
})

/**
 * A file of another build. Whichever of two requests is answered first counts, since one may hang.
 * Nothing is kept in the browser's cache: the host marks even "not found" as good for a year.
 */
function unknown(r: Request): Promise<Response> {
  let answered = false
  const ask = () => fetch(r, { cache: 'no-store' }).finally(() => { answered = true })
  const second = new Promise<Response>((ok, fail) => setTimeout(() => { if (!answered) ask().then(ok, fail) }, SECOND))
  return Promise.race([ask(), second])
}

async function fresh(r: Request): Promise<Response> {
  const response = await fetch(r, { signal: AbortSignal.timeout(PATIENCE) })
  if (response.type === 'opaqueredirect') return response
  if (response.status >= 500) throw new Error('the server has a problem')
  // All of it within the time limit: a page that stops half way is worse than the stored one.
  return whole(response)
}
