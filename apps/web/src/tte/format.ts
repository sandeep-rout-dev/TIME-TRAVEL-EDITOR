/** A moment as people write it: the time today, the day before that. */
export function moment(ms: number, now = Date.now()): string {
  const [d, n] = [new Date(ms), new Date(now)]
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === n.toDateString()) return `Today, ${time}`
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() && { year: 'numeric' }) })}, ${time}`
}

export const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
