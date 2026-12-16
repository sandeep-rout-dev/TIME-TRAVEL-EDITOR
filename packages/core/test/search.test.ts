import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { findAll, History, TimeSearch, timeSearch } from '../src/index.ts'
import { pick, play, scenario, frac } from './scenario.ts'

describe('search in steps', () => {
  test('stays right while the newest version is still being typed', () => {
    const h = new History('', { now: () => 0 })
    const s = new TimeSearch(h, 'cat')
    for (const c of 'cat') {
      h.insert(h.head.rope.length, c)
      expect(s.advance()).toBe(true)
    }
    expect([s.counts, s.events]).toEqual([[0, 1], [{ version: 1, kind: 'appeared', count: 1 }]])
    h.insert(3, 'x')
    h.delete(1, 2)
    s.advance()
    expect([s.counts, s.events.map((e) => [e.version, e.kind])]).toEqual([[0, 1, 0], [[1, 'appeared'], [2, 'disappeared']]])
  })
  test('stops when its time is up and continues later', () => {
    const h = new History('a', { now: () => 0 })
    for (let i = 0; i < 500; i++) h.insert(0, 'a ')
    const s = new TimeSearch(h, 'a')
    expect(s.advance(0)).toBe(false)
    expect(s.counts.length).toBeLessThan(h.size)
    while (!s.advance(0)) { /* a little more each time */ }
    expect(s.counts).toEqual([...timeSearch(h, 'a').counts])
  })
  test('rejects an empty query', () => {
    expect(() => new TimeSearch(new History(), '')).toThrow(RangeError)
  })
  test('advancing between edits equals searching at the end', () => {
    fc.assert(fc.property(scenario, fc.constantFrom('a', 'ab', 'b a', 'aaa'), fc.boolean(), (s, q, caseSensitive) => {
      const whole = play(s)
      // The same history again, searched as it grows.
      const h = new History(whole.text(0), { now: () => 0 })
      const search = new TimeSearch(h, q, { caseSensitive })
      search.advance()
      for (let id = 1; id < whole.size; id++) {
        h.checkout(whole.parent(id)!)
        const now = h.text()
        h.apply([{ from: 0, to: now.length, text: whole.text(id) }])
        if (h.size <= id) h.apply([{ from: 0, to: 0, text: 'a' }]) // equal texts make no version
        search.advance()
      }
      const r = timeSearch(h, q, { caseSensitive })
      expect([search.counts, search.events]).toEqual([[...r.counts], r.events])
    }), { numRuns: 200 })
  })
})

describe('findAll', () => {
  test('gives the place of every match, overlapping ones too', () => {
    expect(findAll('aaa', 'aa')).toEqual([0, 1])
    expect(findAll('abc', 'x')).toEqual([])
    expect(() => findAll('abc', '')).toThrow(RangeError)
  })
  test('ignoring case never moves a match', () => {
    expect(findAll('İİ Cat cat', 'CAT', { caseSensitive: false })).toEqual([3, 7])
    expect(findAll('ΟΔΟΣ οδός', 'σ', { caseSensitive: false })).toEqual([3])
    expect(findAll('Straße', 'SSE', { caseSensitive: false })).toEqual([])
  })
  test('finds as many matches as time search counts', () => {
    fc.assert(fc.property(scenario, frac, fc.constantFrom('a', 'AB', 'b a'), fc.boolean(), (s, x, q, caseSensitive) => {
      const h = play(s)
      const id = pick(h, x)
      expect(findAll(h.text(id), q, { caseSensitive })).toHaveLength(timeSearch(h, q, { caseSensitive }).counts[id]!)
    }), { numRuns: 200 })
  })
})
