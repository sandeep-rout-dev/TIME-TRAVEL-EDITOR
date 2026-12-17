import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { Census, History, magnify, type Node } from '../src/index.ts'
import { play, scenario } from './scenario.ts'

const all = (n: Node | null, into = new Set<Node>()): Set<Node> => {
  if (n) {
    into.add(n)
    if (n.kind === 'branch') { all(n.left, into); all(n.right, into) }
  }
  return into
}

describe('census', () => {
  test('counts shared nodes once, and what full copies would take', () => {
    const h = new History('abcdefgh', { now: () => 0, maxLeaf: 4 })
    const before = all(h.head.rope.root)
    h.insert(8, 'x')
    const c = new Census(h)
    expect(c.advance()).toBe(true)
    const union = all(h.head.rope.root, new Set(before))
    expect([c.versions, c.nodes, c.references]).toEqual([2, union.size, before.size + all(h.head.rope.root).size])
    expect(c.copies).toBe(8 + 9)
  })
  test('agrees with sets of nodes, however it is paused', () => {
    fc.assert(fc.property(scenario, fc.boolean(), (s, paused) => {
      const h = play(s)
      const c = new Census(h)
      if (paused) while (!c.advance(0)) { /* one version at a time */ }
      else c.advance()
      const union = new Set<Node>()
      let references = 0
      let copies = 0
      for (let v = 0; v < h.size; v++) {
        references += all(h.version(v).rope.root).size
        all(h.version(v).rope.root, union)
        copies += h.text(v).length
      }
      const characters = [...union].reduce((n, x) => n + (x.kind === 'leaf' ? x.text.length : 0), 0)
      expect([c.versions, c.nodes, c.references, c.copies, c.characters]).toEqual([h.size, union.size, references, copies, characters])
    }), { numRuns: 200 })
  })
})

test('magnifying keeps every version and only makes the pieces smaller', () => {
  fc.assert(fc.property(scenario, (s) => {
    const h = play(s, 64)
    if (h.size > 1) h.bookmark(1, 'mark')
    for (const l of h.lines()) if (l > 0) h.nameLine(l, `line ${l}`)
    const m = magnify(h, 8)
    expect([m.size, m.head.id]).toEqual([h.size, h.head.id])
    for (let v = 0; v < h.size; v++) {
      expect([m.text(v), m.version(v).parents, m.version(v).label, m.version(v).updatedAt, m.lineName(m.lineOf(v))])
        .toEqual([h.text(v), h.version(v).parents, h.version(v).label, h.version(v).updatedAt, h.lineName(h.lineOf(v))])
      for (const n of all(m.version(v).rope.root)) {
        if (n.kind === 'leaf') expect(n.text.length).toBeLessThanOrEqual(8)
        expect(n.birth).toBeLessThanOrEqual(v)
      }
    }
    const [a, b] = [new Census(m), new Census(h)]
    a.advance(); b.advance()
    expect(a.copies).toBe(b.copies)
  }), { numRuns: 200 })
})

test('a magnified edit still shares all but its own path', () => {
  const h = new History('The tide came in slowly. We watched it from the harbour wall, the two of us, with our shoes off.', { now: () => 0 })
  h.insert(24, ' Nobody spoke.')
  const m = magnify(h, 16)
  const [a, b] = [all(m.version(0).rope.root), all(m.version(1).rope.root)]
  const shared = [...b].filter((n) => a.has(n)).length
  expect(a.size).toBeGreaterThan(8)
  expect(shared).toBeGreaterThan(5)
})
