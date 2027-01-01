/** What the page can ask of the project storage. */
import type { EntryRecord, FileForm, NodeRecord, ProjectBatch, ProjectInfo, ProjectMeta, ProjectReport, Run, VersionRecord } from '@rootline/core'

export interface FileHead { file: number; maxLeaf: number; size: number; batch: { nextNodeId: number } }

/** The parts of a project in the order they arrive. `files` is always first. */
export interface Pieces {
  files(heads: FileHead[]): void
  nodes(file: number, records: NodeRecord[]): void
  versions(file: number, records: VersionRecord[]): void
  entries(records: EntryRecord[]): void
}

export interface Opened {
  meta: ProjectMeta
  files: FileHead[]
  head: number
  lineNames: [number, string][]
  forms: [number, FileForm][]
  runs: Run[]
  lost: number[]
  stored: boolean
  report: ProjectReport
  /** How many times damaged records of this project have been set aside. */
  aside: number
}

export interface PlainFile { path: string; bytes: Uint8Array }

export interface ProjectRequests {
  list(): Promise<ProjectMeta[]>
  create(title: string, files: [path: string, text: string][]): Promise<string>
  rename(id: string, title: string): Promise<void>
  remove(id: string): Promise<void>
  write(id: string, batch: ProjectBatch, info: ProjectInfo): Promise<void>
  /** The project with all of its history, compressed. */
  exportFile(id: string): Promise<{ file: Uint8Array; damaged: boolean }>
  /** A file with history, from here or from Rootline. */
  importFile(name: string, bytes: Uint8Array): Promise<{ id: string; damaged: boolean }>
  /** Plain files as a new project. `skipped`: what is not text. No project if nothing is left. */
  importFiles(title: string, files: PlainFile[]): Promise<{ id: string | null; skipped: string[] }>
  /** Records set aside after damage, or everything stored. JSON. */
  rescued(id: string): Promise<string>
}

export interface ProjectStorage extends ProjectRequests {
  open(id: string, on: Pieces): Promise<Opened>
  onRestart(fn: () => void): () => void
}
