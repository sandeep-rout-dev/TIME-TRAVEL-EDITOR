import { channel, type WorkerLike } from '../../engine/client.ts'
import type { Pieces, ProjectStorage } from './protocol.ts'

export function connectProjects(start: () => WorkerLike): ProjectStorage {
  const { call, onRestart } = channel(start)
  return {
    list: () => call('list', []),
    create: (title, files) => call('create', [title, files]),
    rename: (id, title) => call('rename', [id, title]),
    remove: (id) => call('remove', [id]),
    write: (id, batch, info) => call('write', [id, batch, info]),
    exportFile: (id) => call('exportFile', [id]),
    importFile: (name, bytes) => call('importFile', [name, bytes]),
    importFiles: (title, files) => call('importFiles', [title, files]),
    rescued: (id) => call('rescued', [id]),
    open: (id, on) => call('open', [id], (piece, data) => (on[piece as keyof Pieces] as (...a: unknown[]) => void)(...data)),
    onRestart,
  }
}

let shared: ProjectStorage | undefined
export const projects = (): ProjectStorage =>
  (shared ??= connectProjects(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })))
