/** A short sentence for what happened in a version. */
import { diff, type History } from '@rootline/core'

const LONGEST = 30

function quote(text: string, more = false): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= LONGEST && !more) return `“${t}”`
  const cut = t.slice(0, LONGEST)
  const space = t.slice(0, LONGEST + 1).lastIndexOf(' ')
  return `“${(space > LONGEST / 2 ? cut.slice(0, space) : cut).trimEnd()}…”`
}

export function describeVersion(h: History, id: number): string {
  const { parents, summary: s, rope } = h.version(id)
  const [parent, source] = parents
  if (parent === undefined) return 'Start of the document'
  if (source !== undefined) return `Merged ${h.lineName(h.lineOf(source))} into ${h.lineName(h.lineOf(id))}`
  const blank = s.preview.trim() === ''
  if (s.deleted === 0) return blank ? 'Added space' : `Wrote ${quote(s.preview, s.inserted > s.preview.length)}`
  if (s.inserted === 0 && s.edits > 0 && !blank) return `Deleted ${quote(s.preview, s.deleted > s.preview.length)}`
  const changes = diff(h, parent, id)
  if (changes.length === 0) return 'No lasting change'
  if (changes.length > 1) return `Changed ${changes.length} places`
  const c = changes[0]!
  const before = h.version(parent).rope.slice(c.aFrom, c.aTo)
  const after = rope.slice(c.bFrom, c.bTo)
  if (!before.trim() && !after.trim()) return after.length > before.length ? 'Added space' : 'Removed space'
  if (!after.trim()) return `Deleted ${quote(before)}`
  if (!before.trim()) return `Wrote ${quote(after)}`
  return `Replaced ${quote(before)} with ${quote(after)}`
}
