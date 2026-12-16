import fc from 'fast-check'
import { expect, test } from 'vitest'
import { applyChanges, diff, myers, planMerge, timeSearch } from '../src/index.ts'
import { frac, pick, play, scenario } from './scenario.ts'

const runs = { numRuns: 300 }

test('diff between any two versions turns one into the other', () => {
  fc.assert(fc.property(scenario, frac, frac, fc.constantFrom('word' as const, 'char' as const), (s, x, y, granularity) => {
    const h = play(s)
    const [a, b] = [pick(h, x), pick(h, y)]
    const changes = diff(h, a, b, { granularity })
    expect(applyChanges(h.text(a), h.text(b), changes)).toBe(h.text(b))
    changes.forEach((c, i) => {
      expect(c.aTo - c.aFrom + c.bTo - c.bFrom).toBeGreaterThan(0)
      if (i > 0) {
        expect(c.aFrom).toBeGreaterThan(changes[i - 1]!.aTo)
        expect(c.bFrom).toBeGreaterThan(changes[i - 1]!.bTo)
      }
    })
  }), runs)
})

test('character diff is never smaller than the true minimum (sanity check on both)', () => {
  fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
    const h = play(s)
    const [a, b] = [pick(h, x), pick(h, y)]
    const size = (cs: { aFrom: number; aTo: number; bFrom: number; bTo: number }[]) =>
      cs.reduce((t, c) => t + c.aTo - c.aFrom + c.bTo - c.bFrom, 0)
    const ours = size(diff(h, a, b, { granularity: 'char' }))
    const best = size(myers([...h.text(a)], [...h.text(b)])!)
    expect(ours).toBeGreaterThanOrEqual(best)
  }), runs)
})

test('a clean merge equals applying both sides\' changes to the base', () => {
  fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
    const h = play(s)
    const [a, b] = [pick(h, x), pick(h, y)]
    if (h.contains(a, b) || h.contains(b, a)) return // covered by the next test
    const plan = planMerge(h, a, b)
    const back = planMerge(h, b, a)
    expect(back.conflicts.length).toBe(plan.conflicts.length)
    if (plan.conflicts.length) return
    const m = h.merge(a, b)
    expect(h.text(m.id)).toBe(h.text(h.merge(b, a).id))
    // Model: replay every base→ours and base→theirs change onto the base text.
    const base = h.text(plan.base)
    const pieces = [...diff(h, plan.base, a).map((c) => ({ ...c, src: h.text(a) })), ...diff(h, plan.base, b).map((c) => ({ ...c, src: h.text(b) }))]
      .sort((p, q) => p.aFrom - q.aFrom)
    let out = '', i = 0
    let prev: (typeof pieces)[number] | undefined
    for (const p of pieces) {
      const text = p.src.slice(p.bFrom, p.bTo)
      // The same change made on both sides is applied once, as in Git's three-way merge.
      const duplicate = prev && prev.aFrom === p.aFrom && prev.aTo === p.aTo && prev.src.slice(prev.bFrom, prev.bTo) === text
      if (p.aFrom < i || duplicate) continue
      out += base.slice(i, p.aFrom) + text
      i = p.aTo
      prev = p
    }
    expect(h.text(m.id)).toBe(out + base.slice(i))
  }), runs)
})

test('merging a descendant gives the descendant\'s text with no conflicts', () => {
  fc.assert(fc.property(scenario, frac, (s, x) => {
    const h = play(s)
    const b = h.head.id
    const path = h.path(b)
    const a = path[Math.floor(x * (path.length - 0.0001))]!
    if (a === b) return
    expect(planMerge(h, a, b).conflicts).toEqual([])
    expect(h.text(h.merge(a, b).id)).toBe(h.text(b))
  }), runs)
})

test('time search agrees with searching every version in full', () => {
  fc.assert(fc.property(scenario, fc.constantFrom('a', 'ab', 'b a', 'c\n', 'aaa'), (s, q) => {
    const h = play(s)
    const r = timeSearch(h, q)
    const naive = (t: string) => {
      let n = 0
      for (let i = t.indexOf(q); i !== -1; i = t.indexOf(q, i + 1)) n++
      return n
    }
    for (let id = 0; id < h.size; id++) expect(r.counts[id]).toBe(naive(h.text(id)))
  }), runs)
})

test('blame matches the origin of every character', () => {
  fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
    const h = play(s)
    const id = pick(h, x)
    const r = h.version(id).rope
    const spans = h.blame(id)
    const flat = spans.flatMap((sp) => Array.from({ length: sp.to - sp.from }, () => sp.version))
    expect(flat).toEqual(Array.from({ length: r.length }, (_, i) => r.originAt(i)))
    spans.forEach((sp, i) => i > 0 && expect(sp.version).not.toBe(spans[i - 1]!.version))
    const from = Math.floor(y * r.length)
    expect(h.blame(id, from).reduce((t, sp) => t + sp.to - sp.from, 0)).toBe(r.length - from)
  }), runs)
})

test('merge base and containment agree with collecting every ancestor', () => {
  fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
    const h = play(s)
    const [a, b] = [pick(h, x), pick(h, y)]
    const ancestors = (id: number) => {
      const seen = new Set<number>()
      const todo = [id]
      for (let v = todo.pop(); v !== undefined; v = todo.pop()) {
        if (seen.has(v)) continue
        seen.add(v)
        todo.push(...h.version(v).parents)
      }
      return seen
    }
    const [aa, bb] = [ancestors(a), ancestors(b)]
    expect(h.mergeBase(a, b)).toBe(Math.max(...[...aa].filter((v) => bb.has(v))))
    expect(h.contains(a, b)).toBe(aa.has(b))
  }), runs)
})
