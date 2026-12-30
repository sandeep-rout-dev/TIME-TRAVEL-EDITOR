/** Finds text in the files as they are now. */
import { findAll, type Project } from '@rootline/core'

export const MOST_MATCHES = 1000
const LONGEST = 200

export interface FoundLine {
  line: number
  /** Without the indent, and shortened around the first match if it is very long. */
  text: string
  /** Where the matches are in `text`. */
  at: number[]
  /** The first match, in the whole file. */
  from: number
}
export interface FoundFile { file: number; path: string; lines: FoundLine[] }

export function searchFiles(p: Project, query: string, caseSensitive: boolean): { files: FoundFile[]; total: number; more: boolean } {
  const files: FoundFile[] = []
  let total = 0
  if (!query) return { files, total, more: false }
  for (const { file, path } of p.files()) {
    const text = p.text(file)
    const matches = findAll(text, query, { caseSensitive })
    if (matches.length === 0) continue
    const more = total + matches.length > MOST_MATCHES
    if (more) matches.length = MOST_MATCHES - total
    total += matches.length
    const lines: FoundLine[] = []
    let line = 1
    let begin = 0
    for (let i = 0; i < matches.length;) {
      const from = matches[i]!
      for (let next = text.indexOf('\n', begin); next !== -1 && next < from; next = text.indexOf('\n', begin)) {
        begin = next + 1
        line++
      }
      const stop = text.indexOf('\n', from)
      const end = stop === -1 ? text.length : stop
      const at: number[] = []
      while (i < matches.length && matches[i]! <= end) at.push(matches[i++]!)
      const indent = begin + /^\s*/.exec(text.slice(begin, from))![0].length
      const cut = from - indent > LONGEST / 2 ? from - 40 : indent
      const shown = text.slice(cut, Math.min(end, cut + LONGEST))
      lines.push({ line, text: shown, at: at.map((a) => a - cut).filter((a) => a + query.length <= shown.length || a === from - cut), from })
    }
    if (lines.length > 0) files.push({ file, path, lines })
    if (more) return { files, total, more }
  }
  return { files, total, more: false }
}
