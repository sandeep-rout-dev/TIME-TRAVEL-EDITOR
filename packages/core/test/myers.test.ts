import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { myers, type Hunk } from '../src/index.ts'

const apply = <T>(a: readonly T[], b: readonly T[], hunks: Hunk[]) => {
  const out: T[] = []
  let i = 0
  for (const h of hunks) {
    out.push(...a.slice(i, h.aFrom), ...b.slice(h.bFrom, h.bTo))
    i = h.aTo
  }
  return [...out, ...a.slice(i)]
}
const cost = (hunks: Hunk[]) => hunks.reduce((s, h) => s + (h.aTo - h.aFrom) + (h.bTo - h.bFrom), 0)
/** Textbook O(nm) dynamic programme: the minimum insertions + deletions. */
const editDistance = (a: string[], b: string[]) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = a[i - 1] === b[j - 1] ? prev[j - 1]! : 1 + Math.min(prev[j]!, row[j - 1]!)
    }
    prev = row
  }
  return prev[b.length]!
}

describe('myers', () => {
  test('equal inputs need no hunks', () => expect(myers([...'abc'], [...'abc'])).toEqual([]))
  test('the classic example from the paper', () => {
    const a = [...'ABCABBA'], b = [...'CBABAC']
    const hunks = myers(a, b)!
    expect(apply(a, b, hunks).join('')).toBe('CBABAC')
    expect(cost(hunks)).toBe(5)
  })
  test('pure insertion and pure deletion', () => {
    expect(myers([...'ac'], [...'abc'])).toEqual([{ aFrom: 1, aTo: 1, bFrom: 1, bTo: 2 }])
    expect(myers([...'abc'], [...'ac'])).toEqual([{ aFrom: 1, aTo: 2, bFrom: 1, bTo: 1 }])
  })
  test('gives up with null beyond maxD', () => expect(myers([...'aaaa'], [...'bbbb'], 3)).toBeNull())
  test('always transforms a into b with the minimum number of edits', () => {
    const str = fc.string({ unit: fc.constantFrom('a', 'b', 'c'), maxLength: 25 })
    fc.assert(fc.property(str, str, (x, y) => {
      const a = [...x], b = [...y]
      const hunks = myers(a, b)!
      expect(apply(a, b, hunks).join('')).toBe(y)
      expect(cost(hunks)).toBe(editDistance(a, b))
      hunks.forEach((h, i) => {
        expect(h.aTo - h.aFrom + h.bTo - h.bFrom).toBeGreaterThan(0)
        if (i > 0) expect(h.aFrom).toBeGreaterThan(hunks[i - 1]!.aTo) // separated by at least one match
      })
    }), { numRuns: 1000 })
  })
})
