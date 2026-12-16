import { History, planMerge } from '@rootline/core'
import fc from 'fast-check'

const frac = fc.integer({ min: 0, max: 9999 }).map((n) => n / 10_000)
const step = fc.oneof(
  { weight: 5, arbitrary: fc.constant({ kind: 'type' as const, at: 0 }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('go' as const), at: frac }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('merge' as const), at: frac }) },
)

/** Random histories with branches and merges. */
export const histories = fc.array(step, { maxLength: 60, size: 'max' }).map((steps) => {
  let time = 0
  const h = new History('start', { now: () => (time += 5000) })
  for (const s of steps) {
    const id = Math.floor(s.at * h.size)
    if (s.kind === 'type') h.insert(h.head.rope.length, 'w ')
    else if (s.kind === 'go') h.checkout(id)
    else if (!h.contains(h.head.id, id)) h.merge(h.head.id, id, planMerge(h, h.head.id, id).conflicts.map(() => 'both' as const))
  }
  return h
})

/** A long history: `size` versions on about `lines` lines. */
export function longHistory(size: number, lines: number): History {
  let time = 0
  const h = new History('', { now: () => (time += 5000) })
  let seed = 1
  while (h.size < size) {
    h.insert(h.head.rope.length, 'a ')
    if (h.size % Math.floor(size / lines) === 0) h.checkout((seed = (seed * 48271) % 2147483647) % h.size)
  }
  return h
}

export { frac }
