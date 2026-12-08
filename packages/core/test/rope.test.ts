import { describe, expect, test } from 'vitest'
import { Rope } from '../src/index.ts'
import { checkInvariants, leaves, nodeSet } from './invariants.ts'

const small = { maxLeaf: 4 }

describe('reading', () => {
  test('an empty rope has no text and one line', () => {
    const r = Rope.from('')
    expect([r.toString(), r.length, r.lineCount, r.height]).toEqual(['', 0, 1, 0])
    expect(r.positionAt(0)).toEqual({ line: 0, column: 0 })
  })
  test('round-trips text spanning many leaves', () => {
    const r = Rope.from('the quick brown fox', small)
    expect(r.toString()).toBe('the quick brown fox')
    expect([...r.chunks()].length).toBeGreaterThan(1)
    expect([...r.chunks()].join('')).toBe('the quick brown fox')
  })
  test('charAt reads across leaves', () => {
    const r = Rope.from('abcdefghij', small)
    expect([0, 3, 4, 9].map((i) => r.charAt(i))).toEqual(['a', 'd', 'e', 'j'])
  })
  test('slice reads a range across leaves', () => {
    const r = Rope.from('abcdefghij', small)
    expect(r.slice(2, 9)).toBe('cdefghi')
    expect(r.slice(7)).toBe('hij')
    expect(r.slice(3, 3)).toBe('')
  })
  test('does not cut an emoji in half when chunking', () => {
    for (const leaf of leaves(Rope.from('abc😀def😀', small).root)) {
      expect(leaf.text.isWellFormed()).toBe(true)
    }
  })
  test('builds a logarithmic tree', () => {
    expect(Rope.from('x'.repeat(4096), small).height).toBe(10)
  })
})

describe('editing', () => {
  test('inserts at the start, middle and end', () => {
    const r = Rope.from('hello', small)
    expect(r.insert(0, '>>').toString()).toBe('>>hello')
    expect(r.insert(2, 'XXXXXX').toString()).toBe('heXXXXXXllo')
    expect(r.insert(5, '!').toString()).toBe('hello!')
    expect(Rope.from('').insert(0, 'a').toString()).toBe('a')
  })
  test('deletes ranges, including everything', () => {
    const r = Rope.from('abcdefghij', small)
    expect(r.delete(2, 8).toString()).toBe('abij')
    expect(r.delete(0, 10).toString()).toBe('')
  })
  test('replaces a range', () => {
    expect(Rope.from('abcdef', small).replace(1, 5, 'ZZ').toString()).toBe('aZZf')
  })
  test('splits and concatenates back', () => {
    const [a, b] = Rope.from('abcdefghij', small).split(3)
    expect([a.toString(), b.toString()]).toEqual(['abc', 'defghij'])
    expect(a.concat(b).toString()).toBe('abcdefghij')
  })
  test('joins trees of very different heights and stays balanced', () => {
    const big = Rope.from('a'.repeat(1000), small)
    const tiny = Rope.from('bbbb', small)
    for (const r of [big.concat(tiny), tiny.concat(big)]) checkInvariants(r)
    expect(tiny.concat(big).toString()).toBe('bbbb' + 'a'.repeat(1000))
  })
  test('edits that change nothing return the same version', () => {
    const r = Rope.from('abc')
    expect(r.insert(1, '')).toBe(r)
    expect(r.delete(2, 2)).toBe(r)
  })
})

describe('errors', () => {
  const r = Rope.from('abc')
  test.each([
    ['insert past end', () => r.insert(4, 'x')],
    ['insert before start', () => r.insert(-1, 'x')],
    ['fractional offset', () => r.insert(1.5, 'x')],
    ['reversed delete', () => r.delete(2, 1)],
    ['delete past end', () => r.delete(0, 4)],
    ['charAt end', () => r.charAt(3)],
    ['slice past end', () => r.slice(0, 4)],
    ['split past end', () => r.split(4)],
    ['position past end', () => r.positionAt(4)],
    ['missing line', () => r.offsetAt(1, 0)],
    ['column past line end', () => Rope.from('a\nb').offsetAt(0, 2)],
    ['originAt end', () => r.originAt(3)],
    ['mismatched leaf sizes', () => r.concat(Rope.from('x', small))],
    ['leaf size too small', () => Rope.from('x', { maxLeaf: 1 })],
  ])('%s throws RangeError', (_name, act) => expect(act).toThrow(RangeError))
})

describe('lines', () => {
  const r = Rope.from('ab\n\ncdef\n', small)
  test('counts lines, including the one after a final newline', () => expect(r.lineCount).toBe(4))
  test('offset to line and column', () => {
    expect([0, 2, 3, 4, 8, 9].map((o) => r.positionAt(o))).toEqual([
      { line: 0, column: 0 }, { line: 0, column: 2 }, { line: 1, column: 0 },
      { line: 2, column: 0 }, { line: 2, column: 4 }, { line: 3, column: 0 },
    ])
  })
  test('line and column to offset', () => {
    expect([r.offsetAt(0, 1), r.offsetAt(1, 0), r.offsetAt(2, 4), r.offsetAt(3, 0)]).toEqual([1, 3, 8, 9])
  })
})

describe('persistence', () => {
  test('a typed character copies one path and shares every other node', () => {
    const before = Rope.from('x'.repeat(4094), { maxLeaf: 4 })
    const after = before.insert(4094, 'y', 1)
    const old = nodeSet(before.root)
    const fresh = [...nodeSet(after.root)].filter((n) => !old.has(n))
    expect(fresh.length).toBe(before.height + 1)
    expect(before.toString()).toBe('x'.repeat(4094))
  })
  test('backspace also copies only one path', () => {
    const before = Rope.from('x'.repeat(4096), { maxLeaf: 8 })
    const after = before.delete(2001, 2002, 1)
    const old = nodeSet(before.root)
    expect([...nodeSet(after.root)].filter((n) => !old.has(n)).length).toBe(before.height + 1)
  })
})

describe('provenance', () => {
  test('each character remembers the version that wrote it', () => {
    const r = Rope.from('aaaa', { ...small, stamp: 1 }).insert(2, 'bb', 2).delete(1, 3, 3).insert(3, 'c', 4)
    expect(r.toString()).toBe('abaca')
    expect([...r.toString()].map((_c, i) => r.originAt(i))).toEqual([1, 2, 1, 4, 1])
  })
  test('new nodes carry the editing version as their birth stamp', () => {
    const a = Rope.from('abcdefgh', { ...small, stamp: 1 })
    const b = a.insert(4, 'Z', 2)
    const old = nodeSet(a.root)
    for (const n of nodeSet(b.root)) expect(n.birth).toBe(old.has(n) ? 1 : 2)
  })
})
