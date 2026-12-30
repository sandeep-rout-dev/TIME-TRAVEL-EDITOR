/** An open project. Loading, saving and locking are shared with documents (see LiveSession). */
import { type CoalesceOptions, Project, ProjectAssembler, type ProjectBatch, projectInfo, type ProjectMeta, type ProjectReport, ProjectWriter } from '@rootline/core'
import { rest } from '../../engine/read.ts'
import { LiveSession, type Page, type View } from '../../engine/session.ts'
import type { ProjectStorage } from './protocol.ts'

export type ProjectView = View<ProjectMeta, ProjectReport>

const SLICE = 8

export class ProjectSession extends LiveSession<Project, ProjectBatch, ProjectMeta, ProjectReport> {
  private readonly storage: ProjectStorage
  private readonly coalesce: CoalesceOptions

  private constructor(storage: ProjectStorage, id: string, page: Page, coalesce: CoalesceOptions) {
    super(new Project(), storage.onRestart, id, page)
    this.storage = storage
    this.coalesce = coalesce
  }

  static open(storage: ProjectStorage, id: string, { page = { window, document }, coalesce = {} }: { page?: Page; coalesce?: CoalesceOptions } = {}): ProjectSession {
    const s = new ProjectSession(storage, id, page, coalesce)
    void s.start()
    return s
  }

  get project(): Project {
    return this.content
  }

  /** Rebuilds the project in short slices, so the page stays responsive. */
  protected async read(early: (text: string | null, meta: ProjectMeta) => void) {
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
    const opened = await this.storage.open(this.id, {
      files: (heads) => { parts = new ProjectAssembler(heads) },
      nodes: (file, records) => build(records, (p, some) => p.addNodes(file, some)),
      versions: (file, records) => build(records, (p, some) => p.putVersions(file, some)),
      entries: (records) => build(records, (p, some) => p.addEntries(some)),
    })
    early(null, opened.meta)
    await busy
    const { project, writer } = parts!.finish(opened, { coalesce: this.coalesce })
    return { content: project, writer, meta: opened.meta, report: opened.report, aside: opened.aside }
  }

  protected write(batch: ProjectBatch): Promise<void> {
    return this.storage.write(this.id, batch, projectInfo(this.project))
  }

  protected storeTitle(title: string): Promise<void> {
    return this.storage.rename(this.id, title)
  }

  protected storeCopy(title: string): Promise<string> {
    return storeProject(this.storage, title, this.project)
  }
}

/** Stores a whole project as a new one and returns its id. */
export async function storeProject(to: ProjectStorage, title: string, project: Project): Promise<string> {
  const id = await to.create(title, [])
  await to.write(id, new ProjectWriter(project).collect(), projectInfo(project))
  return id
}
