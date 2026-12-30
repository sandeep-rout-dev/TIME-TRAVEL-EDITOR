/**
 * Three-way merge of two states of a project. Every file is judged on its own, against the
 * newest entry both sides include: changed on one side only, that side wins; changed on
 * both, the parts (whether it exists, its name, its text) are compared one by one.
 */
import { type MergePlan, planMerge, type Resolution } from './merge.ts'
import type { Project } from './project.ts'
import type { FileState } from './tree.ts'

/** What happens to one file. Without a question, `ours` and `theirs` say what each side has. */
export interface FileMerge {
  file: number
  ours: FileState | null
  theirs: FileState | null
  /** A question: one side deleted the file and the other changed it. Says who still has it. */
  presence?: { ours: boolean; theirs: boolean }
  /** A question: both sides renamed it, differently. */
  name?: { ours: string; theirs: string }
  /** Both sides changed the text. Its conflicts are questions. */
  text?: MergePlan
  /** The settled path and version, where nothing has to be asked. */
  path?: string
  version?: number
}

export interface FileChoice {
  presence?: 'ours' | 'theirs'
  name?: 'ours' | 'theirs'
  /** One for each conflict of the text; null while it is open. */
  text?: readonly (Resolution | null)[]
}

export interface ProjectMergePlan {
  base: number
  ours: number
  theirs: number
  /** Files that will change, and files with questions. */
  files: FileMerge[]
  /** How many questions there are. */
  open: number
}

const equal = (a: FileState | null, b: FileState | null) => a?.path === b?.path && a?.version === b?.version

export function planProjectMerge(p: Project, ours: number, theirs: number): ProjectMergePlan {
  const base = p.mergeBase(ours, theirs)
  const [b, o, t] = [base, ours, theirs].map((id) => p.version(id).tree) as [Tree, Tree, Tree]
  const files: FileMerge[] = []
  for (const file of b.changed(t)) {
    const [was, mine, other] = [b, o, t].map((tree) => tree.get(file) ?? null) as [FileState | null, FileState | null, FileState | null]
    if (equal(mine, other)) continue
    const f: FileMerge = { file, ours: mine, theirs: other }
    if (equal(mine, was)) {
      if (other) Object.assign(f, { path: other.path, version: other.version })
    } else if (!mine || !other) f.presence = { ours: mine !== null, theirs: other !== null }
    else {
      const side = <K extends keyof FileState>(k: K) => (mine[k] === other[k] || other[k] === was?.[k] ? mine[k] : mine[k] === was?.[k] ? other[k] : undefined)
      const path = side('path')
      const version = side('version')
      if (path === undefined) f.name = { ours: mine.path, theirs: other.path }
      else f.path = path
      if (version === undefined) f.text = planMerge(p.history(file), mine.version, other.version, was?.version, { lines: true })
      else f.version = version
      if (path === mine.path && version === mine.version) continue
    }
    files.push(f)
  }
  const open = files.reduce((n, f) => n + (f.presence ? 1 : 0) + (f.name ? 1 : 0) + (f.text?.conflicts.length ?? 0), 0)
  return { base, ours, theirs, files, open }
}
type Tree = ReturnType<Project['version']>['tree']

/** `path`, changed as little as possible so that it clashes with none of the others. */
export function freePath(path: string, others: readonly string[], label: string): string {
  const files = new Set(others)
  const folders = new Set(others.flatMap((o) => o.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'))))
  const mark = label.replace(/[/\\\0-\x1f\x7f]/g, '-').trim() || 'other'
  const parts = path.split('/')
  let done = ''
  parts.forEach((part, i) => {
    const leaf = i === parts.length - 1
    const taken = (name: string) => files.has(done + name) || (leaf && folders.has(done + name))
    const dot = leaf ? part.lastIndexOf('.') : -1
    const [stem, ending] = dot > 0 ? [part.slice(0, dot), part.slice(dot)] : [part, '']
    let name = part
    for (let n = 1; taken(name); n++) name = `${stem} (${mark}${n > 1 ? ` ${n}` : ''})${ending}`
    done += leaf ? name : `${name}/`
  })
  return done
}
