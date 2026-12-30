import { History, magnify, type Node } from '@rootline/core'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { play, scenario } from '../../../../packages/core/test/scenario.ts'
import { fitLimit, shownTree } from './tree.ts'

/** A short text with a dozen steps. */
function buildSample(): History {
  const h = new History('The tide came in slowly. We watched it from the harbour wall. '.repeat(3), { now: () => 0 })
  for (let i = 1; i <= 12; i++) h.replace(i * 3, i * 3 + 2, `${i} words`)
  return h
}

const all = (n: Node | null, into = new Set<Node>()): Set<Node> => {
  if (n) {
    into.add(n)
    if (n.kind === 'branch') { all(n.left, into); all(n.right, into) }
  }
  return into
}
const frac = fc.double({ min: 0, max: 0.9999, noNaN: true })

describe('the picture of two trees', () => {
  test('with every fold open, each node of both trees is there once, with its right status', () => {
    fc.assert(fc.property(scenario.map((s) => play(s)), frac, frac, (h, x, y) => {
      const [ra, rb] = [h.version(Math.floor(x * h.size)).rope, h.version(Math.floor(y * h.size)).rope]
      const [a, b] = [all(ra.root), all(rb.root)]
      const t = shownTree(ra, rb, { limit: Infinity })
      expect(new Set(t.nodes.map((n) => n.node))).toEqual(new Set([...a, ...b]))
      expect(t.nodes).toHaveLength(new Set([...a, ...b]).size)
      for (const n of t.nodes) {
        expect(n.fold).toBeNull()
        expect(n.status).toBe(a.has(n.node) ? (b.has(n.node) ? 'shared' : 'old') : 'fresh')
      }
      const branches = [...new Set([...a, ...b])].filter((n) => n.kind === 'branch').length
      expect(t.links).toHaveLength(2 * branches)
      expect([t.shared, t.old, t.fresh]).toEqual([[...b].filter((n) => a.has(n)).length, [...a].filter((n) => !b.has(n)).length, [...b].filter((n) => !a.has(n)).length])
    }), { numRuns: 300 })
  })

  test('no two nodes lie on the same spot, and children are below their parents', () => {
    fc.assert(fc.property(scenario.map((s) => play(s)), frac, frac, fc.constantFrom(5, 20, Infinity), (h, x, y, limit) => {
      const t = shownTree(h.version(Math.floor(x * h.size)).rope, h.version(Math.floor(y * h.size)).rope, { limit })
      expect(new Set(t.nodes.map((n) => `${n.column}:${n.row}`)).size).toBe(t.nodes.length)
      for (const l of t.links) expect(t.nodes[l.to]!.row).toBeGreaterThan(t.nodes[l.from]!.row)
      for (const n of t.nodes) expect(n.column >= 0 && n.column < t.columns && n.row >= 0 && n.row < t.rows).toBe(true)
    }), { numRuns: 300 })
  })

  test('folds account for everything they hide', () => {
    const h = new History('lorem ipsum '.repeat(80_000), { now: () => 0 })
    h.insert(500_000, 'X')
    const [ra, rb] = [h.version(0).rope, h.version(1).rope]
    const t = shownTree(ra, rb, { limit: 60 })
    expect(t.nodes.length).toBeLessThanOrEqual(60)
    expect(t.shared).toBeGreaterThan(5000)
    expect(t.nodes.filter((n) => n.status === 'fresh')).toHaveLength(t.fresh) // the new path is never folded
    const seen = new Set<Node>()
    for (const n of t.nodes) {
      if (n.fold) for (const x of all(n.node)) seen.add(x)
      else seen.add(n.node)
      if (n.fold) expect(n.fold).toEqual({ nodes: all(n.node).size, fresh: [...all(n.node)].filter((x) => !all(ra.root).has(x)).length })
    }
    expect(seen.size).toBe(t.shared + t.old + t.fresh)
  })

  test('an opened fold shows its children, even past the limit', () => {
    const h = new History('lorem ipsum '.repeat(2000), { now: () => 0 })
    h.insert(50, 'X')
    const [ra, rb] = [h.version(0).rope, h.version(1).rope]
    const before = shownTree(ra, rb, { limit: 30 })
    const fold = before.nodes.find((n) => n.fold)!
    const after = shownTree(ra, rb, { limit: 30, opened: new Set([fold.node]) })
    expect(after.nodes.find((n) => n.node === fold.node)!.fold).toBeNull()
  })

  test('the sample, magnified, shows a path and shares the rest', () => {
    const m = magnify(buildSample(), 16)
    const t = shownTree(m.version(3).rope, m.version(4).rope, { limit: 60 })
    expect(t.fresh).toBeGreaterThan(1)
    expect(t.shared).toBeGreaterThan(5)
  })

  test('folds just enough to fit the space', () => {
    const m = magnify(buildSample(), 16)
    const [a, b] = [m.version(11).rope, m.version(12).rope]
    const columns = [30, 14, 8].map((c) => shownTree(a, b, { limit: fitLimit(a, b, c) }).columns)
    expect(columns[0]).toBeLessThanOrEqual(30)
    expect(columns[1]).toBeLessThanOrEqual(14)
    expect(columns[1]).toBeGreaterThan(9) // not more than needed
    expect(shownTree(a, b, { limit: fitLimit(a, b, 1) }).nodes.length).toBeGreaterThanOrEqual(8) // too narrow for any picture: it scrolls
  })

  test('empty texts have no tree', () => {
    const h = new History('')
    expect(shownTree(h.head.rope, h.head.rope, { limit: 60 })).toMatchObject({ nodes: [], links: [], shared: 0, old: 0, fresh: 0 })
  })
})
