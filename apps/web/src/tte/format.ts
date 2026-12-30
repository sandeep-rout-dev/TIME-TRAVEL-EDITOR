// Prepared once: asking a date to write itself is about a hundred times slower, and lists show many.
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const dayAndYear = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export const clock = (ms: number) => time.format(ms)

/** A moment as people write it: the time today, the day before that. */
export function moment(ms: number, now = Date.now()): string {
  const [d, n] = [new Date(ms), new Date(now)]
  if (d.toDateString() === n.toDateString()) return `Today, ${time.format(d)}`
  return `${dayOf(d, n)}, ${time.format(d)}`
}

export const dayOf = (d: Date, now: Date) => (d.getFullYear() === now.getFullYear() ? day : dayAndYear).format(d)
