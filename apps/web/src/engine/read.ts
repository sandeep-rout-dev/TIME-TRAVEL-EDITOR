/** Reads a stored document and rebuilds its history in short slices, so the page stays responsive. */
import { type DocMeta, type History, HistoryAssembler, type HistoryWriter } from '@rootline/core'
import type { OpenResult, Storage } from './protocol.ts'

const SLICE = 8
export const rest = () => new Promise<void>((ok) => setTimeout(ok, 0))

/** `early` gets the current text first, before the history is there. */
export async function readDocument(storage: Storage, id: string, early: (text: string | null, meta: DocMeta) => void = () => {}): Promise<OpenResult & { history: History; writer: HistoryWriter }> {
  let pieces: HistoryAssembler | undefined
  let busy = Promise.resolve()
  const build = <T>(records: T[], add: (a: HistoryAssembler, r: T[]) => void) => {
    busy = busy.then(async () => {
      let since = performance.now()
      for (let i = 0; i < records.length; i += 100) {
        add(pieces!, records.slice(i, i + 100))
        if (performance.now() - since > SLICE) {
          await rest()
          since = performance.now()
        }
      }
      await rest()
    })
    busy.catch(() => { /* reported below */ })
  }
  const r = await storage.open(id, {
    text: (text, meta) => {
      pieces = new HistoryAssembler(meta.maxLeaf)
      early(text, meta)
    },
    nodes: (n) => build(n, (a, x) => a.addNodes(x)),
    versions: (v) => build(v, (a, x) => a.putVersions(x)),
  })
  await busy
  return { ...r, ...pieces!.finish(r.head, r.nextNodeId, r.lineNames) }
}
