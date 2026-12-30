/** The files of a project as the rows of a tree. Folders exist only through the files in them. */
export type Row = { name: string; path: string; depth: number; /** Place among its neighbours, for screen readers. */ place: number; of: number }
  & ({ kind: 'folder'; open: boolean } | { kind: 'file'; file: number })

interface Folder { folders: Map<string, Folder>; files: { name: string; path: string; file: number }[] }

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** `closed` holds the paths of folders whose content is hidden. */
export function rows(files: readonly { path: string; file: number }[], closed: ReadonlySet<string>): Row[] {
  const root: Folder = { folders: new Map(), files: [] }
  for (const { path, file } of files) {
    const parts = path.split('/')
    let at = root
    for (const part of parts.slice(0, -1)) {
      let next = at.folders.get(part)
      if (!next) at.folders.set(part, next = { folders: new Map(), files: [] })
      at = next
    }
    at.files.push({ name: parts.at(-1)!, path, file })
  }
  const out: Row[] = []
  const walk = ({ folders, files }: Folder, base: string, depth: number) => {
    const of = folders.size + files.length
    let place = 0
    for (const [name, inside] of [...folders].sort((a, b) => names.compare(a[0], b[0]))) {
      const path = base + name
      const open = !closed.has(path)
      out.push({ kind: 'folder', name, path, depth, open, place: ++place, of })
      if (open) walk(inside, `${path}/`, depth + 1)
    }
    for (const f of files.sort((a, b) => names.compare(a.name, b.name))) out.push({ kind: 'file', ...f, depth, place: ++place, of })
  }
  walk(root, '', 0)
  return out
}
