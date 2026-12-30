/** Which of the files someone chose become part of a project, and under which paths. */
export const MOST_BYTES = 2_000_000
const NEVER = new Set(['node_modules', '.git'])

export function chosen<F extends { path: string; size: number }>(files: readonly F[]): { title: string; take: F[]; left: string[] } {
  const [first] = files
  const root = first?.path.includes('/') ? first.path.slice(0, first.path.indexOf('/')) : null
  const shared = root !== null && files.every((f) => f.path.startsWith(`${root}/`))
  const title = shared ? root : files.length === 1 ? first!.path.replace(/(?<=.)\.[^.]*$/, '') : 'Imported files'
  const take: F[] = []
  const left = new Set<string>()
  for (const f of files) {
    const path = shared ? f.path.slice(root.length + 1) : f.path
    const never = path.split('/').find((p) => NEVER.has(p))
    if (never) left.add(never)
    else if (f.size > MOST_BYTES) left.add(path)
    else take.push({ ...f, path })
  }
  return { title, take, left: [...left] }
}
