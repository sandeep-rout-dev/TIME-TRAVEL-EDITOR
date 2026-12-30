/** The worker's side of the protocol. Free of worker globals, so tests can run it directly. */
import { CorruptDocumentError, type DocumentStore, exportHistory, gunzip, gzip, type History } from '@rootline/core'
import type { FromHost, ToHost } from './client.ts'
import type { FromWorker, OpenResult, Requests } from './protocol.ts'

const PIECE = 2000
const PRUNE_AFTER = 5000

/** Offsets count "\n" as the only line end. */
export const normalizeLines = (text: string) => text.replace(/\r\n?/g, '\n')

async function readFile(name: string, bytes: Uint8Array): Promise<{ history: string } | { title: string; text: string }> {
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b
  const raw = zipped ? await gunzip(bytes).catch(() => { throw new CorruptDocumentError('the file is damaged') }) : decode(bytes)
  if (zipped || /\.(rootline|json)$/i.test(name) || raw.startsWith('{"format":"rootline-history"')) return { history: raw }
  return { title: name.replace(/\.[^.]+$/, '') || 'Imported document', text: normalizeLines(raw) }
}

export function decode(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new CorruptDocumentError('this is not a text file or a Rootline history file')
  }
  if (text.includes('\0')) throw new CorruptDocumentError('this is not a text file or a Rootline history file')
  return text
}

export function createHost(store: Promise<DocumentStore>, post: (m: FromWorker) => void) {
  const requests: Requests = {
    list: async () => (await store).list(),
    create: async (title, text = '') => (await (await store).create(title, normalizeLines(text))).id,
    rename: async (id, title) => (await store).rename(id, title),
    remove: async (id) => (await store).remove(id),
    write: async (id, batch, info) => (await store).writeBatch(id, batch, info),
    async exportFile(id) {
      const { history, meta, report } = await (await store).load(id)
      return { file: await gzip(exportHistory(history, meta.title)), dropped: report.dropped }
    },
    async importFile(name, bytes) {
      const s = await store
      const file = await readFile(name, bytes)
      if ('text' in file) return { id: (await s.create(file.title, file.text)).id, dropped: 0 }
      const { id, report } = await s.importJson(file.history)
      return { id, dropped: report.dropped }
    },
    async rescued(id) {
      const s = await store
      const aside = await s.quarantined(id)
      return JSON.stringify(aside.length > 0 ? aside : await s.rawRecords(id))
    },
  }

  async function open(n: number, id: string): Promise<OpenResult> {
    const s = await store
    const { history, report, meta } = await s.load(id, (text, m) => post({ n, piece: 'text', data: [text, m] }))
    const { nodes, versions, head, nextNodeId, lineNames } = s.snapshot(history)
    for (const [piece, records] of [['nodes', nodes], ['versions', versions]] as const) {
      for (let i = 0; i < records.length; i += PIECE) post({ n, piece, data: records.slice(i, i + PIECE) })
    }
    pruneLater(s, id, history)
    return { meta, head, nextNodeId, lineNames, report, aside: await s.asideCount(id) }
  }

  /** Cleaning up after the last visit can wait until this one has settled. */
  function pruneLater(s: DocumentStore, id: string, history: History): void {
    setTimeout(() => { s.prune(id, history).catch(() => { /* only wastes space; tried again next time */ }) }, PRUNE_AFTER)
  }

  return respond(post as (m: FromHost) => void, (n, op, args) => (op === 'open'
    ? open(n, args[0] as string)
    : (requests[op as keyof Requests] as (...a: unknown[]) => Promise<unknown>)(...args)))
}

/** Runs each request and sends back its answer, or its error as a name and a message. */
export const respond = (post: (m: FromHost) => void, act: (n: number, op: string, args: unknown[]) => Promise<unknown>) =>
  async ({ n, op, args }: ToHost): Promise<void> => {
    try {
      post({ n, ok: true, value: await act(n, op, args) })
    } catch (e) {
      const { name, message } = e instanceof Error || e instanceof DOMException ? e : new Error(String(e))
      post({ n, ok: false, error: { name, message } })
    }
  }
