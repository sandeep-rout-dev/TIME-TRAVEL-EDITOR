import { DocumentStore } from '@rootline/core'
import { createHost } from './host.ts'

const store = (async () => {
  try {
    return await DocumentStore.open()
  } catch (e) {
    throw Object.assign(new Error(e instanceof Error ? e.message : 'IndexedDB is not available'), { name: 'StorageBlockedError' })
  }
})()
store.catch(() => { /* each request reports it */ })

const handle = createHost(store, (m, transfer = []) => postMessage(m, { transfer }))
addEventListener('message', (e) => { void handle(e.data) })
