import { ProjectStore } from '@rootline/core'
import { createProjectHost } from './host.ts'

const store = (async () => {
  try {
    return await ProjectStore.open()
  } catch (e) {
    throw Object.assign(new Error(e instanceof Error ? e.message : 'IndexedDB is not available'), { name: 'StorageBlockedError' })
  }
})()
store.catch(() => { /* each request reports it */ })

const handle = createProjectHost(store, (m) => postMessage(m))
addEventListener('message', (e) => { void handle(e.data) })
