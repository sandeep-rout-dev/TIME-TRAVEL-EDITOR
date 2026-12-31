/**
 * What happened to every line of a file: when it was written, when it was changed, and which
 * lines are gone. One pass over chosen versions, oldest first. The heatmap, the deleted lines
 * and Code DNA are all read from it.
 */
import type { History } from './history.ts'
import { lineDiff, LineText } from './lines.ts'

export interface StoryPoint {
  version: number
  /** The caller's own number for this moment. Must go up. */
  moment: number
}

export interface StoryLine {
  born: number
  /** The moments it was rewritten at, oldest first. */
  changed: number[]
}

export interface GoneBlock {
  /** The line of the last version that it stood before, counted from 0. */
  before: number
  text: string[]
  /** When it was deleted. */
  moment: number
}

/** For one of the points: the moment that each line was last written, and a number that stays with the line. */
export interface StoryPicture { at: number; written: Int32Array; ids: Int32Array }

interface Gone { text: string; moment: number }
/** Never changed once made, so that two stories can share them. */
interface Live extends StoryLine {
  id: number
  /** Deleted lines that stood right before this one. */
  above: readonly Gone[]
}
/** All that is known after some of the points. */
interface State {
  live: readonly Live[]
  /** Deleted lines after the last one. */
  tail: readonly Gone[]
  text: LineText
  ids: number
}
const NOTHING: readonly Gone[] = []
const EMPTY: State = { live: [], tail: NOTHING, text: new LineText(''), ids: 0 }

/** More pairs of lines than this are not compared one by one. */
const MOST_PAIRS = 40_000
const words = (line: string) => line.match(/[\p{L}\p{N}_$]+/gu) ?? []

export class LineStory {
  private readonly h: History
  private readonly points: readonly StoryPoint[]
  private readonly wanted: ReadonlySet<number>
  private now = EMPTY
  /** How it was before the last point, which may still grow. */
  private before = EMPTY
  /** How many points `before` knows. */
  private sure = 0
  /** How many points have been read. */
  done = 0
  readonly pictures: StoryPicture[] = []

  /** `pictures`: the points, by their place in the list, that `pictures` should have. */
  constructor(h: History, points: readonly StoryPoint[], pictures: Iterable<number> = []) {
    this.h = h
    this.points = points
    this.wanted = new Set(pictures)
  }

  /** A story of other points that starts from what this one knows, if they begin in the same way. No pictures. */
  goOn(points: readonly StoryPoint[]): LineStory {
    const next = new LineStory(this.h, points)
    const known = this.sure
    if (known > points.length) return next
    for (let i = 0; i < known; i++) if (points[i]!.version !== this.points[i]!.version || points[i]!.moment !== this.points[i]!.moment) return next
    next.now = next.before = this.before
    next.done = next.sure = known
    return next
  }

  /** The lines of the last version read. */
  get lines(): StoryLine[] {
    return this.now.live.map(({ born, changed }) => ({ born, changed }))
  }

  /** Reads on until `performance.now()` reaches `until`, at least one point. True when all are read. */
  advance(until = Infinity): boolean {
    while (this.done < this.points.length) {
      this.before = this.now
      this.sure = this.done
      this.now = this.read(this.now, this.points[this.done]!, this.points[this.done - 1])
      if (this.wanted.has(this.done)) this.pictures.push({ at: this.done, written: Int32Array.from(this.now.live, (l) => l.changed.at(-1) ?? l.born), ids: Int32Array.from(this.now.live, (l) => l.id) })
      this.done++
      if (performance.now() >= until) break
    }
    return this.done === this.points.length
  }

  /**
   * Deleted lines that did not come back, in blocks that went at one moment, from top to bottom. A line
   * is back if the same words were written anywhere since. Lines that stayed elsewhere don't count.
   */
  gone(): GoneBlock[] {
    const { live, tail, text } = this.now
    const written = new Map<string, number>()
    const said = text.slice(0, live.length)
    live.forEach((l, i) => {
      const t = said[i]!.trim()
      written.set(t, Math.max(written.get(t) ?? -1, l.changed.at(-1) ?? l.born))
    })
    const out: GoneBlock[] = []
    const take = (list: readonly Gone[], before: number) => {
      for (let i = 0; i < list.length;) {
        const { moment } = list[i]!
        const block: string[] = []
        for (; i < list.length && list[i]!.moment === moment; i++) block.push(list[i]!.text)
        const rest = missing(block, (t) => (written.get(t) ?? -1) >= moment)
        if (rest.length > 0) out.push({ before, text: rest, moment })
      }
    }
    live.forEach((l, i) => { if (l.above.length > 0) take(l.above, i) })
    take(tail, live.length)
    // Something deleted more than once is shown once, as it went last.
    const seen = new Set<string>()
    const twice = new Set<GoneBlock>()
    for (const b of [...out].sort((x, y) => y.moment - x.moment)) {
      const lines = b.text.filter(hasWords).map((t) => t.trim())
      if (lines.every((t) => seen.has(t) || (written.get(t) ?? -1) >= b.moment)) twice.add(b)
      for (const t of lines) seen.add(t)
    }
    return out.filter((b) => !twice.has(b))
  }

  private read(was: State, { version, moment }: StoryPoint, last: StoryPoint | undefined): State {
    if (!last) {
      const text = new LineText(this.h.text(version))
      return { live: text.starts.map((_, id) => ({ id, born: moment, changed: [], above: NOTHING })), tail: NOTHING, text, ids: text.starts.length }
    }
    if (last.version === version) return was
    const text = new LineText(this.h.text(version))
    const hunks = lineDiff(this.h, last.version, version, undefined, { a: was.text, b: text })
    if (hunks.length === 0) return was
    const { live } = was
    let { tail, ids } = was
    const out: Live[] = []
    let at = 0
    /** Takes the place of the deleted lines above the line at `at`, once they have changed. */
    let above: readonly Gone[] | null = null
    const keep = (to: number) => {
      for (; at < to; at++) {
        out.push(above ? { ...live[at]!, above } : live[at]!)
        above = null
      }
    }
    for (const { aFrom, aTo, bFrom, bTo } of hunks) {
      keep(aFrom)
      const old = was.text.slice(aFrom, aTo)
      const come = text.slice(bFrom, bTo)
      const partners = pair(old, come)
      let waiting: Gone[] = []
      const wait = (list: readonly Gone[]) => { for (const g of list) waiting.push(g) }
      let next = 0
      /**
       * New lines up to `to`. What was deleted before them stays before them, except that a line
       * which is back takes the place of its deleted self.
       */
      const fresh = (to: number) => {
        const few = waiting.length * (to - next) <= MOST_PAIRS
        for (; next < to; next++) {
          const t = come[next]!.trim()
          const self = !few || waiting.length === 0 ? -1 : hasWords(t) ? waiting.findIndex((g) => g.text.trim() === t) : waiting[0]!.text.trim() === t ? 0 : -1
          out.push({ id: ids++, born: moment, changed: [], above: self === -1 ? waiting : waiting.slice(0, self) })
          waiting = self === -1 ? [] : waiting.slice(self + 1)
        }
      }
      for (; at < aTo; at++) {
        const line = live[at]!
        wait(above ?? line.above)
        above = null
        const partner = partners[at - aFrom]!
        if (partner === -1) {
          waiting.push({ text: old[at - aFrom]!, moment })
          continue
        }
        fresh(partner)
        out.push({ id: line.id, born: line.born, changed: [...line.changed, moment], above: waiting })
        waiting = []
        next++
      }
      wait(at < live.length ? above ?? live[at]!.above : tail)
      fresh(bTo - bFrom)
      if (at < live.length) above = waiting
      else tail = waiting
    }
    keep(live.length)
    return { live: out, tail, text, ids }
  }
}

const hasWords = (t: string) => words(t).length > 0

/**
 * The part of a deleted block that is still missing: without lines at its edges that are back, or
 * empty. A bracket at the end belongs to what is before it, so it goes only together with that.
 */
function missing(block: readonly string[], back: (line: string) => boolean): string[] {
  const lost = (t: string) => hasWords(t) && !back(t.trim())
  const first = block.findIndex(lost)
  if (first === -1) return []
  let end = block.findLastIndex(lost) + 1
  while (end < block.length && !hasWords(block[end]!)) end++
  // Before the first missing line there may be brackets of its own, but only if nothing there is back.
  let from = block.slice(0, first).some(hasWords) ? first : 0
  while (!block[from]!.trim()) from++
  while (!block[end - 1]!.trim()) end--
  return block.slice(from, end)
}

/**
 * For each old line, the new line it became, or -1. Pairs keep their order and share at least
 * half of their words; of all ways to do that, one that shares the most is taken.
 */
function pair(old: readonly string[], now: readonly string[]): number[] {
  const out = old.map(() => -1)
  if (old.length === 0 || now.length === 0) return out
  const [a, b] = [old.map(words), now.map(words)]
  const alike = (i: number, j: number): number => {
    const [x, y] = [a[i]!, b[j]!]
    if (x.length + y.length === 0) return old[i]!.trim() === now[j]!.trim() ? 0.5 : 0
    const share = common(x, y)
    return share >= 0.5 ? share : 0
  }
  if (old.length * now.length > MOST_PAIRS) {
    for (let i = 0; i < Math.min(old.length, now.length); i++) if (alike(i, i) > 0) out[i] = i
    return out
  }
  const width = now.length + 1
  const best = new Float32Array((old.length + 1) * width)
  const like = new Float32Array(old.length * now.length)
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = now.length - 1; j >= 0; j--) {
      const s = like[i * now.length + j] = alike(i, j)
      best[i * width + j] = Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!, s > 0 ? s + best[(i + 1) * width + j + 1]! : 0)
    }
  }
  for (let i = 0, j = 0; i < old.length && j < now.length;) {
    const here = best[i * width + j]!
    const s = like[i * now.length + j]!
    if (s > 0 && here === Math.fround(s + best[(i + 1) * width + j + 1]!)) out[i++] = j++
    else if (here === best[(i + 1) * width + j]!) i++
    else j++
  }
  return out
}

/** How much two lines share, from 0 to 1. */
function common(x: readonly string[], y: readonly string[]): number {
  const left = new Map<string, number>()
  for (const w of x) left.set(w, (left.get(w) ?? 0) + 1)
  let n = 0
  for (const w of y) {
    const k = left.get(w) ?? 0
    if (k > 0) {
      n++
      left.set(w, k - 1)
    }
  }
  return (2 * n) / (x.length + y.length)
}
