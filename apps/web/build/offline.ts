/** Tells the built service worker which files belong to this build. */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

export function listForOffline(out: string): void {
  const files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'sw.js' && !/^(share\.png|robots\.txt)$/.test(f.name) && // only other sites ask for them
      !/\.(woff|map)$/.test(f.name)) // every browser with service workers reads woff2
    .map((f) => relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/'))
    .sort()
  const hash = createHash('sha256')
  const path = join(out, 'sw.js')
  const code = readFileSync(path, 'utf8')
  hash.update(code)
  for (const f of files) hash.update(f).update(readFileSync(join(out, f)))
  const next = code.replaceAll('__STORE__', JSON.stringify(`rootline-${hash.digest('hex').slice(0, 12)}`)).replaceAll('__FILES__', JSON.stringify(files.map((f) => `/${f}`)))
  if (next === code || /__(STORE|FILES)__/.test(next)) throw new Error('the service worker could not be completed')
  writeFileSync(path, next)
}
