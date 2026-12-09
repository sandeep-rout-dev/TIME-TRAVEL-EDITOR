import { beforeEach, describe, expect, test } from 'vitest'
import { applyChanges, diff, History, planMerge, timeSearch } from '../src/index.ts'

let time = 0
const opts = { now: () => time, maxLeaf: 8 }
beforeEach(() => { time = 0 })
const write = (h: History, at: number, s: string) => { h.insert(at, s); h.seal() }

describe('diff', () => {
  test('shows a word change between parent and child', () => {
    const h = new History('the cat sat on the mat', opts)
    h.replace(4, 7, 'dog')
    const changes = diff(h, 0, 1)
    expect(changes).toEqual([{ aFrom: 4, aTo: 7, bFrom: 4, bTo: 7 }])
    expect(applyChanges(h.text(0), h.text(1), changes)).toBe(h.text(1))
  })
  test('character granularity is available', () => {
    const h = new History('the cat sat', opts)
    h.replace(6, 7, 'r')
    expect(diff(h, 0, 1, { granularity: 'char' })).toEqual([{ aFrom: 6, aTo: 7, bFrom: 6, bTo: 7 }])
  })
  test('works backwards and across branches', () => {
    const h = new History('one two three', opts)
    write(h, 0, 'A ')
    h.checkout(0)
    write(h, 13, ' B')
    expect(applyChanges(h.text(1), h.text(2), diff(h, 1, 2))).toBe('one two three B')
    expect(applyChanges(h.text(2), h.text(0), diff(h, 2, 0))).toBe('one two three')
    expect(diff(h, 2, 2)).toEqual([])
  })
  test('skips shared subtrees: one edit in 1 MB visits only a few nodes', () => {
    const h = new History('lorem ipsum '.repeat(90_000), { now: () => 0 })
    h.insert(500_000, 'X')
    const stats = { visited: 0 }
    diff(h, 0, 1, { stats })
    expect(stats.visited).toBeLessThan(150)
  })
})

describe('merge', () => {
  const branches = () => {
    const h = new History('alpha beta gamma delta', opts) // v0
    h.replace(0, 5, 'ALPHA'); h.seal() // v1 ours
    h.checkout(0)
    h.replace(17, 22, 'DELTA'); h.seal() // v2 theirs
    return h
  }
  test('edits to different words merge cleanly, with two parents', () => {
    const h = branches()
    expect(planMerge(h, 1, 2).conflicts).toEqual([])
    const m = h.merge(1, 2)
    expect([h.text(m.id), m.parents, h.head.id, m.sealed]).toEqual(['ALPHA beta gamma DELTA', [1, 2], 3, true])
    expect(h.children(2)).toContain(3)
  })
  test('merged text keeps the version that really wrote it', () => {
    const h = branches()
    const m = h.merge(1, 2)
    expect(h.blame(m.id).map((s) => [s.from, s.to, s.version])).toEqual([[0, 5, 1], [5, 17, 0], [17, 22, 2]])
  })
  test('both sides changing the same word is a conflict', () => {
    const h = new History('the cat sat', opts)
    h.replace(4, 7, 'dog'); h.seal()
    h.checkout(0)
    h.replace(4, 7, 'cow'); h.seal()
    const plan = planMerge(h, 1, 2)
    expect(plan.base).toBe(0)
    expect(plan.conflicts.map(({ base, ours, theirs }) => [base, ours, theirs])).toEqual([['cat', 'dog', 'cow']])
    expect(() => h.merge(1, 2)).toThrow(RangeError)
    expect(h.text(h.merge(1, 2, ['theirs']).id)).toBe('the cow sat')
    expect(h.text(h.merge(1, 2, ['both']).id)).toBe('the dogcow sat')
    expect(h.text(h.merge(1, 2, [{ text: 'pig' }]).id)).toBe('the pig sat')
    expect(h.text(h.merge(1, 2, ['ours']).id)).toBe('the dog sat')
  })
  test('the same change on both sides is not a conflict', () => {
    const h = new History('the cat sat', opts)
    h.replace(4, 7, 'dog'); h.seal()
    h.checkout(0)
    h.replace(4, 7, 'dog'); h.seal()
    expect(planMerge(h, 1, 2).conflicts).toEqual([])
  })
  test('merging something already contained is refused', () => {
    const h = branches()
    expect(() => h.merge(1, 0)).toThrow(RangeError)
    expect(() => h.merge(1, 1)).toThrow(RangeError)
  })
})

describe('time search', () => {
  test('finds when text appeared and disappeared', () => {
    const h = new History('a b', opts) // v0
    write(h, 3, ' needle') // v1
    write(h, 0, 'x ') // v2
    h.delete(5, 12); h.seal() // v3
    const r = timeSearch(h, 'needle')
    expect([...r.counts]).toEqual([0, 1, 1, 0])
    expect(r.events).toEqual([{ version: 1, kind: 'appeared', count: 1 }, { version: 3, kind: 'disappeared', count: 0 }])
  })
  test('counts matches that span an edit point', () => {
    const h = new History('nee dle', opts)
    h.delete(3, 4); h.seal()
    expect([...timeSearch(h, 'needle').counts]).toEqual([0, 1])
  })
  test('can ignore case; rejects an empty query', () => {
    const h = new History('Needle', opts)
    expect([...timeSearch(h, 'needle', { caseSensitive: false }).counts]).toEqual([1])
    expect(() => timeSearch(h, '')).toThrow(RangeError)
  })
})

describe('blame', () => {
  test('gives a span per writing version, with times', () => {
    time = 100
    const h = new History('hello ', opts)
    time = 200
    write(h, 6, 'world')
    expect(h.blame(1)).toEqual([{ from: 0, to: 6, version: 0, createdAt: 100 }, { from: 6, to: 11, version: 1, createdAt: 200 }])
    expect(h.blame(1, 4, 8)).toEqual([{ from: 4, to: 6, version: 0, createdAt: 100 }, { from: 6, to: 8, version: 1, createdAt: 200 }])
  })
})
