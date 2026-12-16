/** The one storage worker, and small helpers shared by the pages. */
import { type History, HistoryWriter } from '@rootline/core'
import { openStorage } from './client.ts'
import type { Storage } from './protocol.ts'

let shared: Storage | undefined
export const storage = (): Storage => (shared ??= openStorage())

export const documentInfo = ({ head, size, maxLeaf }: History) =>
  ({ size, maxLeaf, preview: head.rope.slice(0, Math.min(120, head.rope.length)) })

/** Stores a whole history as a new document and returns its id. */
export async function storeNew(to: Storage, title: string, history: History): Promise<string> {
  const id = await to.create(title)
  await to.write(id, new HistoryWriter(history).collect(), documentInfo(history))
  return id
}

export function download(name: string, data: string | Uint8Array, type = 'application/octet-stream'): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim() || 'document' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`
