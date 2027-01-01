/** Puts the files that a file imports into one job, in the order they have to be made. */
import type { Parser } from '@lezer/common'
import { tidyPath } from '@rootline/core'
import { IMPORT, type Module } from './protocol.ts'

const CALL = `self[${JSON.stringify(IMPORT)}]`

export interface Problem { message: string; path: string; line: number }
export const canRun = (path: string) => /\.m?js$/i.test(path)

interface Import { from: number; to: number; name: string; /** Where the word `import` of an `import()` is. */ call?: number }

const lineAt = (text: string, at: number) => text.slice(0, at).split('\n').length

/** The names a module imports, and where they stand. Without the quotes. */
export function importsOf(parser: Parser, text: string): Import[] {
  const out: Import[] = []
  parser.parse(text).iterate({
    enter(n) {
      const { parent } = n.node
      if (n.name === 'DynamicImport') {
        const first = n.node.getChild('String')
        // A name that is made while the code runs cannot be known here. The import itself says so then.
        out.push(first ? { from: first.from + 1, to: first.to - 1, name: text.slice(first.from + 1, first.to - 1), call: n.from } : { from: n.from, to: n.from, name: '', call: n.from })
      }
      // `export default 'text'` has a string as well.
      if (n.name !== 'String' || !(parent?.name === 'ImportDeclaration' || (parent?.name === 'ExportDeclaration' && n.node.prevSibling?.name === 'from'))) return
      out.push({ from: n.from + 1, to: n.to - 1, name: text.slice(n.from + 1, n.to - 1) })
    },
  })
  return out
}

/** The first place that the parser cannot make sense of. Browsers do not all tell it. */
export function syntaxAt(parser: Parser, text: string): number | null {
  let at: number | null = null
  parser.parse(text).iterate({ enter(n) { if (n.type.isError && at === null) at = n.from } })
  return at === null ? null : lineAt(text, at)
}

/** `files`: the text of every file by its path. */
export function modulesOf(parser: Parser, files: ReadonlyMap<string, () => string>, entry: string): { modules: Module[] } | { problem: Problem } {
  const modules: Module[] = []
  const made = new Map<string, number>()
  const open: string[] = []

  const find = (from: string, name: string): string | string[] => {
    const folder = from.split('/').slice(0, -1).join('/')
    let want: string
    try {
      want = tidyPath(name.startsWith('/') ? name.slice(1) : join(folder, name))
    } catch {
      return []
    }
    const tried = [want, `${want}.js`, `${want}.mjs`, `${want}/index.js`]
    return tried.find((p) => files.has(p)) ?? tried
  }

  const visit = (path: string): Problem | null => {
    const text = files.get(path)!()
    if (/\.json$/i.test(path)) {
      try {
        JSON.parse(text)
      } catch (e) {
        return { message: `${path} is not valid JSON: ${e instanceof Error ? e.message : e}`, path, line: Number(/line (\d+)/.exec(String(e))?.[1] ?? 1) }
      }
      made.set(path, modules.push({ path, code: [`export default JSON.parse(${JSON.stringify(text)})`] }) - 1)
      return null
    }
    open.push(path)
    const code: (string | number)[] = []
    let at = 0
    for (const { from, to, name, call } of importsOf(parser, text)) {
      if (call !== undefined) {
        code.push(text.slice(at, call), CALL)
        at = call + 'import'.length
        if (name === '' && from === to) continue
      }
      const problem = (message: string): Problem => ({ message, path, line: lineAt(text, from) })
      if (name.startsWith('node:')) return problem(`“${name}” belongs to Node. Code here runs in the browser.`)
      if (!/^\.{0,2}\//.test(name)) return problem(/^(https?:)?\/\//.test(name) || name.includes(':') ? `“${name}” is on the network. Code here can only import files of this project.` : `“${name}” is a package. Code here can only import files of this project, such as “./${name}.js”.`)
      const found = find(path, name)
      if (typeof found !== 'string') return problem(`There is no file “${found[0] ?? name}” at this moment.`)
      if (!canRun(found) && !/\.json$/i.test(found)) return problem(`“${found}” is not JavaScript, so it can’t be imported.`)
      if (open.includes(found)) return problem(`${[...open.slice(open.indexOf(found)), found].join(' → ')}: files that import each other in a circle can’t be run yet.`)
      if (!made.has(found)) {
        const wrong = visit(found)
        if (wrong) return wrong
      }
      code.push(text.slice(at, from), made.get(found)!)
      at = to
      // `with { type: 'json' }` is about files on a server; here it is a module already.
      const extra = /^["']\s*(?:with|assert)\s*\{[^}]*\}/.exec(text.slice(to))
      if (extra && /\.json$/i.test(found)) {
        code.push(text[to]!)
        at = to + extra[0].length
      }
    }
    code.push(text.slice(at))
    open.pop()
    made.set(path, modules.push({ path, code }) - 1)
    return null
  }
  const problem = visit(entry)
  return problem ? { problem } : { modules }
}

/** Joins a folder and a relative name, as addresses are joined. */
function join(folder: string, name: string): string {
  const out = folder ? folder.split('/') : []
  for (const part of name.split('/')) {
    if (part === '' || part === '.') continue
    if (part !== '..') out.push(part)
    else if (out.pop() === undefined) throw new RangeError('outside the project')
  }
  return out.join('/')
}

/** Where a file imports a name that the other file does not have. Chrome and Safari do not say it. */
export function importOf(error: string, files: Iterable<readonly [path: string, text: string]>): { path: string; line: number } | null {
  const name = /export named:? ['"]?([\w$]+)|Importing binding name '([\w$]+)'/.exec(error)?.slice(1).find(Boolean)
  if (!name) return null
  for (const [path, text] of files) {
    const m = new RegExp(`\\b(?:im|ex)port\\b[^;'"]*?(?<![\\w$])${name.replaceAll('$', '\\$')}(?![\\w$])`).exec(text)
    if (m) return { path, line: lineAt(text, m.index + m[0].length) }
  }
  return null
}

/** More about errors that come from code written for another place. */
export function hintFor(error: string): string | null {
  const name = /^ReferenceError: (?:Can't find variable: )?(\w+)/.exec(error)?.[1]
  if (!name) return null
  if (name === 'require' || name === 'module' || name === 'exports') return 'Code here runs as modules. Use import and export instead.'
  if (['document', 'window', 'alert', 'localStorage', 'prompt'].includes(name)) return 'Code here runs without a page, so there is nothing to show or click.'
  if (['process', '__dirname', '__filename', 'Buffer'].includes(name)) return 'That belongs to Node. Code here runs in the browser.'
  return null
}
