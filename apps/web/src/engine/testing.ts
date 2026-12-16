/** Test helper: the real client and host, joined without a worker thread. */
import { DocumentStore } from '@rootline/core'
import { IDBFactory } from 'fake-indexeddb'
import { connect } from './client.ts'
import { createHost } from './host.ts'
import type { FromWorker, ToWorker } from './protocol.ts'

export function joined(factory = new IDBFactory()) {
  const store = DocumentStore.open(factory)
  const sent: FromWorker[] = []
  const workers: { onerror: ((e: ErrorEvent) => void) | null; silent: boolean }[] = []
  const storage = connect(() => {
    const w = {
      onmessage: null as ((e: MessageEvent<FromWorker>) => void) | null,
      onerror: null as ((e: ErrorEvent) => void) | null,
      silent: false,
      terminate() { w.silent = true },
      postMessage(m: ToWorker) { if (!w.silent) void handle(structuredClone(m)) },
    }
    const handle = createHost(store, (m) => {
      if (w.silent) return
      const copy = structuredClone(m)
      sent.push(copy)
      w.onmessage?.({ data: copy } as MessageEvent<FromWorker>)
    })
    workers.push(w)
    return w
  })
  const crash = () => workers.at(-1)!.onerror?.({} as ErrorEvent)
  return { storage, store, sent, workers, crash }
}
