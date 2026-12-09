// Random histories with branches, shared by the Phase 3 property tests.
import fc from 'fast-check'
import { History, planMerge } from '../src/index.ts'

const frac = fc.integer({ min: 0, max: 10_000 }).map((n) => n / 10_000)
const letter = fc.constantFrom('a', 'b', 'c', ' ', ' ', '\n')
const step = fc.oneof(
  { weight: 6, arbitrary: fc.record({ kind: fc.constant('type' as const), at: frac, text: fc.string({ unit: letter, minLength: 1, maxLength: 4 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('delete' as const), at: frac, len: fc.integer({ min: 1, max: 6 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('checkout' as const), at: frac }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('wait' as const) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('merge' as const), at: frac, pick: fc.constantFrom('ours' as const, 'theirs' as const, 'both' as const) }) },
)
export const scenario = fc.record({
  start: fc.string({ unit: letter, maxLength: 60, size: 'max' }),
  steps: fc.array(step, { maxLength: 60, size: 'max' }),
})
export type Scenario = typeof scenario extends fc.Arbitrary<infer T> ? T : never

export function play(s: Scenario, maxLeaf = 4): History {
  let time = 0
  const h = new History(s.start, { now: () => time, maxLeaf })
  for (const st of s.steps) {
    const len = h.head.rope.length
    if (st.kind === 'type') h.insert(Math.floor(st.at * (len + 1)) % (len + 1), st.text)
    else if (st.kind === 'delete') {
      const from = Math.floor(st.at * len)
      h.delete(from, Math.min(len, from + st.len))
    } else if (st.kind === 'checkout') h.checkout(Math.floor(st.at * (h.size - 0.0001)))
    else if (st.kind === 'merge') {
      const theirs = Math.floor(st.at * (h.size - 0.0001))
      if (h.isAncestor(theirs, h.head.id)) continue
      const n = planMerge(h, h.head.id, theirs).conflicts.length
      h.merge(h.head.id, theirs, Array.from({ length: n }, () => st.pick))
    } else time += 5000
  }
  h.seal()
  return h
}

export const pick = (h: History, f: number) => Math.floor(f * (h.size - 0.0001))
export { frac }
