/** Recorded runs of a project's code, and the search for the step that broke it. */

export interface Run {
  /** The entry whose files were run. */
  entry: number
  /** The file it began with. */
  file: number
  /** When, by the clock. */
  at: number
  ms: number
  /** Ended by itself, without an error that nobody caught. */
  ok: boolean
  error?: string
  /** Where the error is, as the file was then. Lines count from 1. */
  where?: { file: number; line: number }
}

export const MOST_RUNS = 200
const LONGEST_ERROR = 2000

const isInt = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0
const isAmount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0

/** A run from storage or from a file, without anything that does not belong. Null if it makes no sense. */
export function readRun(raw: unknown, entries: number, files: number): Run | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { entry, file, at, ms, ok, error, where } = raw as Record<string, unknown>
  if (!isInt(entry) || entry >= entries || !isInt(file) || file >= files || !isAmount(at) || at > 8.64e15 || !isAmount(ms) || typeof ok !== 'boolean') return null
  const run: Run = { entry, file, at, ms, ok }
  if (error !== undefined) {
    if (typeof error !== 'string') return null
    run.error = error.slice(0, LONGEST_ERROR)
  }
  if (where !== undefined) {
    const w = Object(where) as Record<string, unknown>
    if (!isInt(w.file) || w.file >= files || !isInt(w.line) || w.line === 0) return null
    run.where = { file: w.file, line: w.line }
  }
  return run
}

/**
 * Finds two neighbouring moments of which the first worked and the second did not. The last of
 * the moments is known not to work. It goes back in growing steps until something worked, and
 * then halves the distance, so few moments have to be tried. If nothing worked on the way, it
 * looks into the gaps it left. If it broke and was repaired more than once, this finds one of the
 * places: the first after the newest moment that is known to have worked.
 */
export class BreakSearch {
  /** So many moments are tried while nothing is found that worked. */
  static readonly MOST = 40

  private readonly known: Map<number, boolean>
  private readonly last: number
  private tries = 0

  /** `known`: moments that were tried before. */
  constructor(count: number, known: ReadonlyMap<number, boolean> = new Map()) {
    this.known = new Map(known)
    this.last = count - 1
    this.known.set(this.last, false)
  }

  /** The next moment to try. Null when the search is over. */
  next(): number | null {
    const { good, bad } = this.around()
    if (good >= 0) return bad - good === 1 ? null : (good + bad) >> 1
    if (this.tries >= BreakSearch.MOST) return null
    for (let back = 1, at = this.last - 1; at >= 0; back *= 2, at -= back) if (!this.known.has(at)) return at
    if (this.last > 0 && !this.known.has(0)) return 0
    return this.middle()
  }

  tell(i: number, ok: boolean): void {
    this.tries++
    this.known.set(i, ok)
  }

  /** Null while it goes on. `never`: every moment was tried. `unknown`: none of those that were tried worked. */
  get found(): { good: number; bad: number } | 'never' | 'unknown' | null {
    if (this.next() !== null) return null
    const { good, bad } = this.around()
    return good >= 0 ? { good, bad } : this.known.size > this.last ? 'never' : 'unknown'
  }

  /** The newest moment known to work, and the first after it known not to. */
  private around(): { good: number; bad: number } {
    let good = -1
    for (const [i, ok] of this.known) if (ok && i > good && i < this.last) good = i
    let bad = this.last
    for (const [i, ok] of this.known) if (!ok && i > good && i < bad) bad = i
    return { good, bad }
  }

  /** The middle of the widest gap between moments that were tried, the newest if several are as wide. */
  private middle(): number | null {
    const tried = [-1, ...[...this.known.keys()].sort((a, b) => a - b)]
    let best = 0
    let at: number | null = null
    for (let i = 1; i < tried.length; i++) {
      const gap = tried[i]! - tried[i - 1]! - 1
      if (gap > 0 && gap >= best) [best, at] = [gap, tried[i - 1]! + 1 + (gap >> 1)]
    }
    return at
  }
}
