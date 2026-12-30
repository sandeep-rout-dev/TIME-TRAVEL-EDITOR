/** Reads a stored project and rebuilds it in short slices, so the page stays responsive. */
import { ProjectAssembler, type ProjectMeta, type ProjectOptions } from '@rootline/core'
import { rest } from '../../engine/read.ts'
import type { ProjectStorage } from './protocol.ts'

const SLICE = 8

export async function readProject(storage: ProjectStorage, id: string, options: ProjectOptions = {}, early: (meta: ProjectMeta) => void = () => {}) {
  let parts: ProjectAssembler | undefined
  let busy = Promise.resolve()
  const build = <T>(records: T[], add: (to: ProjectAssembler, some: T[]) => void) => {
    busy = busy.then(async () => {
      let since = performance.now()
      for (let i = 0; i < records.length; i += 100) {
        add(parts!, records.slice(i, i + 100))
        if (performance.now() - since > SLICE) {
          await rest()
          since = performance.now()
        }
      }
    })
    busy.catch(() => { /* reported below */ })
  }
  const opened = await storage.open(id, {
    files: (heads) => { parts = new ProjectAssembler(heads) },
    nodes: (file, records) => build(records, (p, some) => p.addNodes(file, some)),
    versions: (file, records) => build(records, (p, some) => p.putVersions(file, some)),
    entries: (records) => build(records, (p, some) => p.addEntries(some)),
  })
  early(opened.meta)
  await busy
  return { ...parts!.finish(opened, options), meta: opened.meta, report: opened.report, aside: opened.aside }
}
