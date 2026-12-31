/**
 * What happened to every line of a file: when it was written, when it was changed, and which
 * lines are gone. One pass over chosen versions, oldest first. The heatmap, the deleted lines
 * and Code DNA are all read from it.
 */
import type { History } from './history.ts'
import { lineDiff } from './lines.ts'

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
interface Live extends StoryLine {
  id: number
  /** Deleted lines that stood right before this one. */
  above: Gone[]
}

/** More pairs of lines than this are not compared one by one. */
const MOST_PAIRS = 40_000
const words = (line: string) => line.match(/[\p{L}\p{N}_$]+/gu) ?? []

export class LineStory {
  private readonly h: History
  private readonly points: readonly StoryPoint[]
  private readonly wanted: ReadonlySet<number>
  private live: Live[] = []
  /** Deleted lines after the last one. */
  private tail: Gone[] = []
  private text: string[] = []
  private ids = 0
  /** How many points have been read. */
  done = 0
  readonly pictures: StoryPicture[] = []

  /** `pictures`: the points, by their place in the list, that `pictures` should have. */
  constructor(h: History, points: readonly StoryPoint[], pictures: Iterable<number> = []) {
    this.h = h
    this.points = points
    this.wanted = new Set(pictures)
  }

  /** The lines of the last version read. */
  get lines(): StoryLine[] {
    return this.live.map(({ born, changed }) => ({ born, changed }))
  }

  /** Reads on until `performance.now()` reaches `until`, at least one point. True when all are read. */
  advance(until = Infinity): boolean {
    while (this.done < this.points.length) {
      this.read(this.points[this.done]!, this.points[this.done - 1])
      if (this.wanted.has(this.done)) this.pictures.push({ at: this.done, written: Int32Array.from(this.live, (l) => l.changed.at(-1) ?? l.born), ids: Int32Array.from(this.live, (l) => l.id) })
      this.done++
      if (performance.now() >= until) break
    }
    return this.done === this.points.length
  }

  /** Deleted lines that are not there again, in blocks that went at one moment, from top to bottom. */
  gone(): GoneBlock[] {
    const here = new Set(this.text.map((t) => t.trim()))
    const newest = new Map<string, GoneBlock>()
    const take = (list: readonly Gone[], before: number) => {
      for (let i = 0; i < list.length;) {
        let end = i
        while (end < list.length && list[end]!.moment === list[i]!.moment) end++
        const { moment } = list[i]!
        const text = list.slice(i, end).map((g) => g.text)
        i = end
        if (!text.some((t) => words(t).length > 0 && !here.has(t.trim()))) continue
        while (!text[0]!.trim()) text.shift()
        while (!text.at(-1)!.trim()) text.pop()
        const key = text.map((t) => t.trim()).join('\n')
        const known = newest.get(key)
        if (!known || known.moment < moment) newest.set(key, { before, text, moment })
      }
    }
    this.live.forEach((l, i) => take(l.above, i))
    take(this.tail, this.live.length)
    // A block can replace an older one further down, so the map's own order is not the order in the text.
    return [...newest.values()].map((g, i) => ({ g, i })).sort((a, b) => a.g.before - b.g.before || a.i - b.i).map(({ g }) => g)
  }

  private read({ version, moment }: StoryPoint, last: StoryPoint | undefined): void {
    const before = this.text
    if (!last) {
      this.text = this.h.text(version).split('\n')
      this.live = this.text.map(() => ({ id: this.ids++, born: moment, changed: [], above: [] }))
      return
    }
    const hunks = last.version === version ? [] : lineDiff(this.h, last.version, version)
    if (hunks.length === 0) return
    const now = this.text = this.h.text(version).split('\n')
    const out: Live[] = []
    let at = 0
    for (const { aFrom, aTo, bFrom, bTo } of hunks) {
      while (at < aFrom) out.push(this.live[at++]!)
      const partners = pair(before.slice(aFrom, aTo), now.slice(bFrom, bTo))
      let waiting: Gone[] = []
      let next = 0
      /** New lines up to `to`. What was deleted before them stays before them. */
      const fresh = (to: number) => {
        for (; next < to; next++) {
          out.push({ id: this.ids++, born: moment, changed: [], above: waiting })
          waiting = []
        }
      }
      for (; at < aTo; at++) {
        const line = this.live[at]!
        waiting.push(...line.above)
        const partner = partners[at - aFrom]!
        if (partner === -1) {
          waiting.push({ text: before[at]!, moment })
          continue
        }
        fresh(partner)
        out.push({ id: line.id, born: line.born, changed: [...line.changed, moment], above: waiting })
        waiting = []
        next++
      }
      const after = at < this.live.length ? this.live[at]!.above : this.tail
      const rest = bTo - bFrom
      if (next < rest) {
        waiting.push(...after)
        fresh(rest)
      } else waiting.push(...after)
      if (at < this.live.length) this.live[at] = { ...this.live[at]!, above: waiting }
      else this.tail = waiting
    }
    while (at < this.live.length) out.push(this.live[at++]!)
    this.live = out
  }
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
