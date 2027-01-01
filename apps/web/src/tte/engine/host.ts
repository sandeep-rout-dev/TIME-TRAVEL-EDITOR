/** The worker's side. Free of worker globals, so tests can run it directly. */
import { CorruptDocumentError, exportProject, gunzip, gzip, Project, type ProjectReport, type ProjectStore } from '@rootline/core'
import type { FromHost } from '../../engine/client.ts'
import { decode, normalizeLines, readText, respond } from '../../engine/host.ts'
import type { FileHead, Opened, ProjectRequests } from './protocol.ts'

const PIECE = 2000
const PRUNE_AFTER = 5000

const damaged = (r: ProjectReport) => r.dropped > 0 || r.files.length > 0

export function createProjectHost(store: Promise<ProjectStore>, post: (m: FromHost) => void) {
  const requests: ProjectRequests = {
    list: async () => (await store).list(),
    create: async (title, files) => (await (await store).create(title, files.map(([path, text]) => [path, normalizeLines(text)] as const))).id,
    rename: async (id, title) => (await store).rename(id, title),
    remove: async (id) => (await store).remove(id),
    write: async (id, batch, info) => (await store).writeBatch(id, batch, info),
    async exportFile(id) {
      const { project, meta, report } = await (await store).load(id)
      return { file: await gzip(exportProject(project, meta.title)), damaged: damaged(report) }
    },
    async importFile(_name, bytes) {
      const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b
      const json = zipped ? await gunzip(bytes).catch(() => { throw new CorruptDocumentError('the file is damaged') }) : decode(bytes)
      const { id, report } = await (await store).importJson(json)
      return { id, damaged: damaged(report) }
    },
    async importFiles(title, files) {
      const skipped: string[] = []
      const texts = files.flatMap(({ path, bytes }) => {
        try {
          return [{ path, ...readText(bytes) }]
        } catch {
          skipped.push(path)
          return []
        }
      })
      if (texts.length === 0) return { id: null, skipped }
      const project = new Project(texts.map(({ path, text }) => [path, text]))
      texts.forEach(({ form }, file) => project.setForm(file, form))
      return { id: await (await store).add(title, project), skipped }
    },
    rescued: async (id) => (await store).rescued(id),
  }

  async function open(n: number, id: string): Promise<Opened> {
    const s = await store
    const { project, report, meta } = await s.load(id)
    const { files, entries, head, lineNames, forms, runs, lost, stored } = s.snapshot(project)
    const send = (piece: string, records: readonly unknown[], ...first: unknown[]) => {
      for (let i = 0; i < records.length; i += PIECE) post({ n, piece, data: [...first, records.slice(i, i + PIECE)] })
    }
    const heads = files.map(({ file, maxLeaf, size, batch }): FileHead => ({ file, maxLeaf, size, batch: { nextNodeId: batch.nextNodeId } }))
    post({ n, piece: 'files', data: [heads] })
    for (const { file, batch } of files) {
      send('nodes', batch.nodes, file)
      send('versions', batch.versions, file)
    }
    send('entries', entries)
    pruneLater(s, id, project)
    return { meta, files: heads, head, lineNames, forms, runs, lost, stored, report, aside: await s.asideCount(id) }
  }

  /** Cleaning up after the last visit can wait until this one has settled. */
  function pruneLater(s: ProjectStore, id: string, project: Project): void {
    setTimeout(() => { s.prune(id, project).catch(() => { /* only wastes space; tried again next time */ }) }, PRUNE_AFTER)
  }

  return respond(post, (n, op, args) => (op === 'open'
    ? open(n, args[0] as string)
    : (requests[op as keyof ProjectRequests] as (...a: unknown[]) => Promise<unknown>)(...args)))
}
