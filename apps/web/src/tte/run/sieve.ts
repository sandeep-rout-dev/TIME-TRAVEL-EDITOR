/**
 * What comes out of the worker was made beside code that nobody checked, and that code can have
 * changed everything around it. So nothing is taken as it is: only known fields of known kinds
 * go on, and never more than the limits. Used in the frame, and once more in the page.
 */
import { type Level, type Line, MOST_ERROR, MOST_LINES, MOST_TEXT, type Place, type Result } from './protocol.ts'

const LEVELS: ReadonlySet<unknown> = new Set<Level>(['log', 'info', 'warn', 'error', 'debug'])
const ENDS: ReadonlySet<unknown> = new Set<Result['end']>(['ok', 'error', 'slow', 'stopped'])
const field = (x: unknown, key: string): unknown => (typeof x === 'object' && x !== null ? (x as Record<string, unknown>)[key] : undefined)
const whole = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0

export class Sieve {
  private lines = 0
  private size = 0
  cut = false

  /** The lines that may go on. */
  take(raw: unknown): Line[] {
    const out: Line[] = []
    if (!Array.isArray(raw)) return out
    for (const x of raw as unknown[]) {
      const [level, text] = [field(x, 'level'), field(x, 'text')]
      if (!LEVELS.has(level) || typeof text !== 'string') continue
      if (this.lines >= MOST_LINES || this.size >= MOST_TEXT) {
        this.cut = true
        break
      }
      const room = MOST_TEXT - this.size
      if (text.length > room) this.cut = true
      out.push({ level: level as Level, text: text.slice(0, room) })
      this.lines++
      this.size += Math.min(room, text.length)
    }
    return out
  }

  result(raw: unknown): Result {
    const [end, ms, error, where] = ['end', 'ms', 'error', 'where'].map((k) => field(raw, k))
    if (field(raw, 'cut') === true) this.cut = true
    const out: Result = { end: ENDS.has(end) ? end as Result['end'] : 'error', ms: typeof ms === 'number' && ms >= 0 && ms < 1e7 ? ms : 0 }
    // A little more is allowed, for the note that the first of the two sieves has added.
    if (typeof error === 'string') out.error = error.length > MOST_ERROR + 100 ? `${error.slice(0, MOST_ERROR)}… (${error.length.toLocaleString('en')} characters)` : error
    else if (out.end === 'error') out.error = 'The code ended with an error that could not be read'
    const [path, line, column] = ['path', 'line', 'column'].map((k) => field(where, k))
    if (typeof path === 'string' && whole(line)) out.where = { path, line, column: whole(column) ? column : 1 } satisfies Place
    if (this.cut) out.cut = true
    return out
  }
}
