import type { Project } from '@rootline/core'
import { pathOf } from '../parts/Panes.tsx'

/** Every file the project ever had, the deleted ones apart. */
export function FilePick({ project, file, onFile }: { project: Project; file: number; onFile(file: number): void }) {
  const all = Array.from({ length: project.fileCount }, (_, f) => ({ f, path: pathOf(project, f), here: project.head.tree.get(f) !== undefined })).sort((a, b) => (a.path < b.path ? -1 : 1))
  const options = (here: boolean) => all.filter((x) => x.here === here).map((x) => <option key={x.f} value={x.f}>{x.path}</option>)
  const gone = options(false)
  return (
    <label className="pickfile">File <select value={file} onChange={(e) => onFile(Number(e.target.value))}>{options(true)}{gone.length > 0 && <optgroup label="Not in the project now">{gone}</optgroup>}</select></label>
  )
}
