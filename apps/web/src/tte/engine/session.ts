/** An open project. Loading, saving and locking are shared with documents (see LiveSession). */
import { type CoalesceOptions, Project, type ProjectBatch, projectInfo, type ProjectMeta, type ProjectReport, ProjectWriter } from '@rootline/core'
import { LiveSession, type Page, type View } from '../../engine/session.ts'
import type { ProjectStorage } from './protocol.ts'
import { readProject } from './read.ts'

export type ProjectView = View<ProjectMeta, ProjectReport>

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

  protected async read(early: (text: string | null, meta: ProjectMeta) => void) {
    const { project, ...rest } = await readProject(this.storage, this.id, { coalesce: this.coalesce }, (meta) => early(null, meta))
    return { ...rest, content: project }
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
