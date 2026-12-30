/** The page's side of the protocol: each call becomes a message, each answer settles a promise. */
export interface ToHost { n: number; op: string; args: unknown[] }
export type FromHost =
  | { n: number; piece: string; data: unknown[] }
  | { n: number; ok: true; value: unknown }
  | { n: number; ok: false; error: { name: string; message: string } }

export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate'> & {
  onmessage: ((e: MessageEvent<FromHost>) => void) | null
  onerror: ((e: ErrorEvent) => void) | null
}

/** A worker that stops this often without ever answering cannot be started at all. */
const HOPELESS = 3

/** `pieces` hears of the parts of an answer that arrive before it is complete. */
type Pieces = (piece: string, data: unknown[]) => void

export function channel(start: () => WorkerLike) {
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void; pieces: Pieces | undefined }>()
  const restarts = new Set<() => void>()
  let next = 0
  let silentStops = 0
  let worker: WorkerLike | null = launch()

  function launch(): WorkerLike {
    const w = start()
    w.onmessage = ({ data }) => {
      silentStops = 0
      const call = waiting.get(data.n)
      if (!call) return
      if ('piece' in data) {
        call.pieces?.(data.piece, data.data)
        return
      }
      waiting.delete(data.n)
      if (data.ok) call.resolve(data.value)
      else call.reject(Object.assign(new Error(data.error.message), { name: data.error.name }))
    }
    w.onerror = () => {
      if (w !== worker) return
      w.terminate()
      const lost = [...waiting.values()]
      waiting.clear()
      if (++silentStops >= HOPELESS) {
        // Restarting in a loop would never end. The next request tries once more.
        worker = null
        const blocked = Object.assign(new Error('its storage worker could not start'), { name: 'StorageBlockedError' })
        for (const call of lost) call.reject(blocked)
        return
      }
      worker = launch()
      for (const call of lost) call.reject(new Error('storage stopped and was restarted'))
      for (const fn of restarts) fn()
    }
    return w
  }

  const call = <T>(op: string, args: unknown[], pieces?: Pieces) => new Promise<T>((resolve, reject) => {
    const n = next++
    waiting.set(n, { resolve: resolve as (v: unknown) => void, reject, pieces })
    worker ??= launch()
    worker.postMessage({ n, op, args } satisfies ToHost)
  })

  const onRestart = (fn: () => void) => {
    restarts.add(fn)
    return () => { restarts.delete(fn) }
  }
  return { call, onRestart }
}

export type OnRestart = (fn: () => void) => () => void

/** Errors cross the thread boundary as a name and a message; the page tells them apart by name. */
export const isError = (e: unknown, name: 'MissingDocumentError' | 'CorruptDocumentError' | 'StorageBlockedError') =>
  e instanceof Error && e.name === name
