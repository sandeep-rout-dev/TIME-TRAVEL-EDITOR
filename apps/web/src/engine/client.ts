/** The page's side of the protocol: each call becomes a message, each answer settles a promise. */
import type { FromWorker, OpenPieces, OpenResult, Op, Storage, ToWorker } from './protocol.ts'

type WorkerLike = Pick<Worker, 'postMessage' | 'terminate'> & {
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null
  onerror: ((e: ErrorEvent) => void) | null
}

/** A worker that stops this often without ever answering cannot be started at all. */
const HOPELESS = 3

export function connect(start: () => WorkerLike): Storage {
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void; on: OpenPieces | undefined }>()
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
        ;(call.on?.[data.piece] as ((...a: unknown[]) => void) | undefined)?.(...(data.piece === 'text' ? data.data : [data.data]))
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

  const call = <T>(op: Op, args: unknown[], on?: OpenPieces) => new Promise<T>((resolve, reject) => {
    const n = next++
    waiting.set(n, { resolve: resolve as (v: unknown) => void, reject, on })
    worker ??= launch()
    worker.postMessage({ n, op, args } satisfies ToWorker)
  })

  return {
    list: () => call('list', []),
    create: (title, text) => call('create', [title, text]),
    rename: (id, title) => call('rename', [id, title]),
    remove: (id) => call('remove', [id]),
    write: (id, batch, info) => call('write', [id, batch, info]),
    exportFile: (id) => call('exportFile', [id]),
    importFile: (name, bytes) => call('importFile', [name, bytes]),
    rescued: (id) => call('rescued', [id]),
    open: (id, on) => call<OpenResult>('open', [id], on),
    onRestart(fn) {
      restarts.add(fn)
      return () => { restarts.delete(fn) }
    },
  }
}

export const openStorage = () => connect(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }))
