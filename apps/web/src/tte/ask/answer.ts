/** Answers questions about the history. Everything in an answer is a recorded step, or counted from them. */
import { lineDiff, LineStory, type Project, type StepGroup } from '@rootline/core'
import { plural } from '../../ui/files.ts'
import { pathOf } from '../parts/Panes.tsx'
import { pointsOf } from '../studio/lines.ts'
import { spentIn } from '../studio/stats.ts'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { type Action, type Question, understand } from './understand.ts'

export interface Hit { entry: number; text: string; code?: string; file?: number }
export interface Answer {
  /** How the question was understood. */
  understood: string
  says: string
  hits: Hit[]
  /** More fits than is listed. */
  more?: boolean
  /** Nothing was understood. */
  help?: boolean
}
export interface Context {
  project: Project; steps: Steps; now: number
  /** The file in the editor. */
  file: number | null
  head: number
}

const MOST = 40
const VERBS: Record<Action, string> = {
  deleted: 'Deleted lines', written: 'Written lines', changed: 'Changes', created: 'New files', renamed: 'New names', restored: 'Restored moments', merged: 'Merges',
  worked: 'Runs without an error', failed: 'Runs with an error', spent: 'Time spent', most: 'What changed most',
}

// ---------------------------------------------------------------- words

/** "authentication" and "auth", "sorting" and "sort": one is the beginning of the other, after endings are off. */
const stem = (w: string) => { const s = w.toLowerCase().replace(/(?:ations?|ings?|ions?|ers?|ed|es|s)$/, ''); return s.length >= 3 ? s : w.toLowerCase() }
const partsOf = (t: string) => t.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const plain = (w: string) => /^[\p{L}\p{N}]+$/u.test(w)

/** Whether a line has a word. Anything that is not a plain word has to be there as it is written. */
function has(line: string, word: string): boolean {
  if (!plain(word)) return line.toLowerCase().includes(word.toLowerCase())
  const s = stem(word)
  return partsOf(line).some((p) => p.startsWith(s))
}

function named(path: string, word: string): boolean {
  if (/[./]/.test(word)) return path.toLowerCase().endsWith(word.toLowerCase()) || `/${path.toLowerCase()}`.includes(`/${word.toLowerCase().replace(/^\//, '')}`)
  const s = stem(word)
  return partsOf(path).some((p) => p.startsWith(s) || (p.length >= 3 && word.toLowerCase().startsWith(p)))
}

// ---------------------------------------------------------------- looking through the steps

interface Touched { file: number; path: string; added: string[]; removed: string[] }

function touched(p: Project, steps: Steps, g: StepGroup): Touched[] {
  const since = steps.since(g.last)
  const now = p.version(g.last).tree
  if (since === null) return p.files(g.last).map((f) => ({ file: f.file, path: f.path, added: p.text(f.file, g.last).split('\n'), removed: [] }))
  return p.compare(since, g.last).map(({ file, before, after }) => {
    const text = (v: number) => p.history(file).text(v).split('\n')
    const path = (now.get(file) ?? before)!.path
    if (!before || !after) return { file, path, added: after ? text(after.version) : [], removed: before ? text(before.version) : [] }
    if (before.version === after.version) return { file, path, added: [], removed: [] }
    const hunks = lineDiff(p.history(file), before.version, after.version)
    const [a, b] = [text(before.version), text(after.version)]
    return { file, path, added: hunks.flatMap((h) => b.slice(h.bFrom, h.bTo)), removed: hunks.flatMap((h) => a.slice(h.aFrom, h.aTo)) }
  })
}

/** Goes through the points of the timeline from new to old, in slices. */
export class Asking {
  private readonly q: Question
  private readonly c: Context
  private readonly groups: readonly StepGroup[]
  private readonly files: ReadonlySet<number> | null
  private readonly words: readonly string[]
  private at = 0
  private readonly hits: Hit[] = []
  private found = 0
  private readonly seen = new Set<number>()
  private plus = 0
  private minus = 0
  private story: LineStory | null = null

  constructor(question: string, context: Context) {
    this.c = context
    this.q = understand(question, context.now)
    const { project: p, steps } = context
    this.groups = [...steps.groups].sort((a, b) => b.last - a.last)
    const all = Array.from({ length: p.fileCount }, (_, f) => ({ f, path: pathOf(p, f) }))
    // A word is a file if the question says so, if it is written like one, or if it is all there is to go by.
    const { words, files, action } = this.q
    const matching = (w: string) => all.filter((x) => named(x.path, w)).map((x) => x.f)
    const asFile = words.filter((w) => (files.includes(w.toLowerCase()) || /\.\w{1,5}$|\//.test(w) || (words.length === 1 && (action === 'changed' || action === 'spent' || action === 'most') && this.q.named)) && matching(w).length > 0)
    this.files = asFile.length > 0 ? new Set(asFile.flatMap(matching)) : null
    this.words = words.filter((w) => !asFile.includes(w))
  }

  /** True when everything has been read. */
  advance(until = Infinity): boolean {
    if (this.q.line !== null) return this.follow(until)
    if (this.special) return true
    const { project: p, steps } = this.c
    const { time, before } = this.q
    while (this.at < this.groups.length) {
      const g = this.groups[this.at++]!
      if (time && (g.to < time.from || g.from > time.to)) continue
      const hit = this.look(g)
      if (hit) {
        this.found++
        for (const t of hit.files) {
          this.seen.add(t.file)
          this.plus += t.added.length
          this.minus += t.removed.length
        }
        if (this.hits.length < MOST) {
          const entry = before ? steps.since(g.last) ?? g.last : g.last
          const line = hit.code?.trim()
          const label = p.version(g.last).label
          this.hits.push({ entry, text: `${before ? 'Before: ' : ''}${describe(p, g)}${label ? ` (${label})` : ''}`, ...(line && { code: line }), ...(hit.files[0] && { file: hit.files[0].file }) })
        }
      }
      if (performance.now() >= until && this.at < this.groups.length) return false
    }
    return true
  }

  private look(g: StepGroup): { files: Touched[]; code?: string } | null {
    const { project: p, steps } = this.c
    const { action } = this.q
    const { words } = this
    const kind = { created: 'create', renamed: 'rename', restored: 'restore', merged: 'merge' }[action as string]
    if (kind && g.kind !== kind && !(kind === 'rename' && g.kind === 'move')) return null
    const files = touched(p, steps, g).filter((t) => !this.files || this.files.has(t.file))
    if (files.length === 0) return null
    const label = p.version(g.last).label
    if (words.length > 0 && !this.q.named && label && words.every((w) => has(label, w) || label.toLowerCase().includes(w.toLowerCase()))) return { files }
    const side = (t: Touched) => (action === 'deleted' ? t.removed : action === 'written' ? t.added : [...t.added, ...t.removed])
    if (words.length === 0) {
      if (action === 'deleted') {
        const less = files.filter((t) => t.removed.length > t.added.length)
        return less.length > 0 ? { files: less, code: less[0]!.removed.find((l) => l.trim()) ?? '' } : null
      }
      if (action === 'written' && !files.some((t) => t.added.length > 0)) return null
      if (action === 'written') return { files, code: files.flatMap((t) => t.added).find((l) => l.trim()) ?? '' }
      return { files }
    }
    const fitting = files.filter((t) => words.every((w) => side(t).some((l) => has(l, w)) || (kind !== undefined && has(t.path, w))))
    if (action === 'deleted') {
      // A line that was only changed still has the word. Then nothing of it is gone.
      const gone = fitting.filter((t) => words.some((w) => t.removed.filter((l) => has(l, w)).length > t.added.filter((l) => has(l, w)).length))
      return gone.length > 0 ? { files: gone, code: gone[0]!.removed.find((l) => has(l, words[0]!)) ?? '' } : null
    }
    if (fitting.length === 0) return null
    return { files: fitting, code: side(fitting[0]!).find((l) => has(l, words[0]!)) ?? '' }
  }

  /** Reads on in the story of the open file, for a question about a line. */
  private follow(until: number): boolean {
    const { project: p, steps, file, head } = this.c
    if (file === null || !p.version(head).tree.get(file)) return true
    this.story ??= new LineStory(p.history(file), pointsOf(steps, file, head))
    return this.story.advance(until)
  }

  private get special(): boolean {
    const { line, action } = this.q
    return line !== null || action === 'worked' || action === 'failed' || action === 'spent' || action === 'most' || this.empty
  }

  private get empty(): boolean {
    const { time, named, words, line } = this.q
    return !time && !named && words.length === 0 && line === null
  }

  answer(): Answer {
    const { time, action, named, before, line } = this.q
    const { project: p } = this.c
    const where = this.files ? `in ${[...this.files].map((f) => pathOf(p, f)).slice(0, 3).join(', ')}${this.files.size > 3 ? ' and more' : ''}` : ''
    const what = `${before ? 'The moment before: ' : ''}${named ? VERBS[action] : 'Anything'}${this.words.length > 0 ? ` with ${this.words.map((w) => `“${w}”`).join(' and ')}` : ''}`
    const understood = [line === null ? what : `The life of line ${line}`, where, time?.said].filter(Boolean).join(', ')
    if (this.empty) return { understood: '', says: 'That is not a question I can look up.', hits: [], help: true }
    if (line !== null) return { understood, ...this.lineLife(line) }
    if (action === 'worked' || action === 'failed') return { understood, ...this.runs(action === 'worked') }
    if (action === 'spent') {
      const s = Math.round(spentIn(p, time?.from ?? 0, time?.to ?? Infinity, (id) => !this.files || p.version(id).changes.some((c) => this.files!.has(c.file))) / 60_000)
      return { understood, says: `About ${s < 60 ? plural(s, 'minute') : `${plural(Math.floor(s / 60), 'hour')} and ${plural(s % 60, 'minute')}`}. Breaks of over 5 minutes are not counted.`, hits: [] }
    }
    if (action === 'most') {
      const count = new Map<number, { n: number; last: number }>()
      for (let id = 1; id < p.size; id++) {
        const e = p.version(id)
        if (e.kind !== 'edit' || (time && (e.createdAt < time.from || e.createdAt > time.to))) continue
        for (const { file } of e.changes) if (!this.files || this.files.has(file)) count.set(file, { n: (count.get(file)?.n ?? 0) + 1, last: id })
      }
      const files = [...count].sort(([a, x], [b, y]) => y.n - x.n || a - b)
      return { understood, says: files.length === 0 ? `Nothing was changed ${time ? 'then' : 'yet'}.` : 'On every branch:', hits: files.slice(0, 8).map(([file, { n, last }]) => ({ entry: last, file, text: `${pathOf(p, file)}: ${plural(n, 'step')}` })) }
    }
    if (this.found === 0) return { understood, says: 'Nothing in the recorded history fits that.', hits: [] }
    return { understood, says: `${plural(this.found, 'moment')} in ${plural(this.seen.size, 'file')}: ${plural(this.plus, 'line')} added, ${this.minus.toLocaleString('en')} removed.`, hits: this.hits, ...(this.found > this.hits.length && { more: true }) }
  }

  private lineLife(line: number): Pick<Answer, 'says' | 'hits'> {
    const { project: p, steps, file, head } = this.c
    if (file === null || !p.version(head).tree.get(file)) return { says: 'Open a file first, so that it is clear whose line is meant.', hits: [] }
    const text = p.text(file, head).replace(/\n$/, '').split('\n')
    if (line < 1 || line > text.length) return { says: `${pathOf(p, file)} has ${plural(text.length, 'line')}.`, hits: [] }
    const { born, changed } = this.story!.lines[line - 1]!
    const hits = [...changed.toReversed().map((entry) => ({ entry, file, text: `Changed: ${describe(p, steps.of(entry))}` })), { entry: born, file, text: `Written: ${describe(p, steps.of(born))}` }]
    return { says: `Line ${line} of ${pathOf(p, file)}: ${text[line - 1]!.trim() || 'an empty line'}`, hits }
  }

  private runs(ok: boolean): Pick<Answer, 'says' | 'hits'> {
    const { project: p } = this.c
    const { time } = this.q
    if (p.runs.length === 0) return { says: 'The code has not been run yet, so that is not known. Press Run, and after an error “Find where it broke”.', hits: [] }
    const fit = [...new Map(p.runs.filter((r) => r.ok === ok && (!time || (p.version(r.entry).updatedAt >= time.from && p.version(r.entry).updatedAt <= time.to))).map((r) => [r.entry, r])).values()].sort((a, b) => b.entry - a.entry)
    return {
      says: fit.length === 0 ? `No recorded run ended ${ok ? 'without' : 'with'} an error.` : `The newest moments that ${ok ? 'ran without' : 'ended with'} an error. Only moments that were run are known.`,
      hits: fit.slice(0, MOST).map((r) => ({ entry: r.entry, file: r.file, text: describe(p, this.c.steps.of(r.entry)), ...(r.error && { code: r.error.split('\n')[0]! }) })),
    }
  }
}

/** All of it at once. */
export function answer(question: string, context: Context): Answer {
  const a = new Asking(question, context)
  a.advance()
  return a.answer()
}
