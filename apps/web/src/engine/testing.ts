/** Test helper: the real client and host, joined without a worker thread. */
import { DocumentStore } from '@rootline/core'
import { IDBFactory } from 'fake-indexeddb'
import { connect, type FromHost, type ToHost, type WorkerLike } from './client.ts'
import { createHost } from './host.ts'

/** Puts a host behind a client. `workers` and `crash` reach the thread that isn't there. */
export function join<S>(connect: (start: () => WorkerLike) => S, host: (post: (m: FromHost) => void) => (m: ToHost) => Promise<void>) {
  const sent: FromHost[] = []
  const workers: { onerror: ((e: ErrorEvent) => void) | null; silent: boolean }[] = []
  const storage = connect(() => {
    const w = {
      onmessage: null as ((e: MessageEvent<FromHost>) => void) | null,
      onerror: null as ((e: ErrorEvent) => void) | null,
      silent: false,
      terminate() { w.silent = true },
      postMessage(m: ToHost) { if (!w.silent) void handle(structuredClone(m)) },
    }
    const handle = host((m) => {
      if (w.silent) return
      const copy = structuredClone(m)
      sent.push(copy)
      w.onmessage?.({ data: copy } as MessageEvent<FromHost>)
    })
    workers.push(w)
    return w
  })
  const crash = () => workers.at(-1)!.onerror?.({} as ErrorEvent)
  return { storage, sent, workers, crash }
}

export function joined(factory = new IDBFactory()) {
  const store = DocumentStore.open(factory)
  return { ...join(connect, (post) => createHost(store, post)), store }
}
