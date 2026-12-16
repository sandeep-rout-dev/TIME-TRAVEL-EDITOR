/** What the page can ask of storage, and the messages that carry it to the worker. */
import type { BatchInfo, DocMeta, LoadReport, NodeRecord, SaveBatch, VersionRecord } from '@rootline/core'

export interface OpenPieces {
  /** The current text, before anything is validated. */
  text(head: string, meta: DocMeta): void
  nodes(records: NodeRecord[]): void
  versions(records: VersionRecord[]): void
}

export interface OpenResult {
  meta: DocMeta
  head: number
  nextNodeId: number
  lineNames: [number, string][]
  report: LoadReport
}

/** Plain requests: arguments in, one answer out. */
export interface Requests {
  list(): Promise<DocMeta[]>
  create(title: string, text?: string): Promise<string>
  rename(id: string, title: string): Promise<void>
  remove(id: string): Promise<void>
  write(id: string, batch: SaveBatch, info: BatchInfo): Promise<void>
  /** The whole history, compressed. */
  exportFile(id: string): Promise<Uint8Array>
  /** A history file, compressed or not, or a plain text file. `dropped`: damaged versions left out. */
  importFile(name: string, bytes: Uint8Array): Promise<{ id: string; dropped: number }>
  /** Records set aside after damage, or everything stored if the document cannot be opened. JSON. */
  rescued(id: string): Promise<string>
}

export interface Storage extends Requests {
  open(id: string, on: OpenPieces): Promise<OpenResult>
  /** The worker stopped and was replaced; requests it had not answered were rejected. */
  onRestart(fn: () => void): () => void
}

export type Op = keyof Requests | 'open'
export interface ToWorker { n: number; op: Op; args: unknown[] }
export type FromWorker =
  | { n: number; piece: 'text' | 'nodes' | 'versions'; data: unknown[] }
  | { n: number; ok: true; value: unknown }
  | { n: number; ok: false; error: { name: string; message: string } }

/** Errors cross the thread boundary as a name and a message; the page tells them apart by name. */
export const isError = (e: unknown, name: 'MissingDocumentError' | 'CorruptDocumentError' | 'StorageBlockedError') =>
  e instanceof Error && e.name === name
