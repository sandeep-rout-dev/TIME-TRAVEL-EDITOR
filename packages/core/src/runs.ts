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
 * then halves the distance, so few moments have to be tried. If it broke and was repaired more
 * than once, this finds one of the places.
 */
export class BreakSearch {
  private readonly known: Map<number, boolean>
  private good = -1
  private bad: number
  private step = 1

  /** `known`: moments that were tried before. */
  constructor(count: number, known: ReadonlyMap<number, boolean> = new Map()) {
    this.known = new Map(known)
    this.bad = count - 1
    for (const [i, ok] of this.known) if (ok && i < this.bad && i > this.good) this.good = i
    for (const [i, ok] of this.known) if (!ok && i > this.good && i < this.bad) this.bad = i
  }

  /** The next moment to try. Null when the search is over. */
  next(): number | null {
    while (this.found === null) {
      const i = this.good >= 0 ? (this.good + this.bad) >> 1 : Math.max(0, this.bad - this.step)
      const ok = this.known.get(i)
      if (ok === undefined) return i
      this.take(i, ok)
    }
    return null
  }

  tell(i: number, ok: boolean): void {
    this.known.set(i, ok)
  }

  /** Null while it goes on. */
  get found(): { good: number; bad: number } | 'never' | null {
    if (this.good >= 0) return this.bad - this.good === 1 ? { good: this.good, bad: this.bad } : null
    return this.bad === 0 ? 'never' : null
  }

  private take(i: number, ok: boolean): void {
    if (ok) this.good = i
    else {
      this.bad = i
      this.step *= 2
    }
  }
}
