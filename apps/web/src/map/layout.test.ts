import { History } from '@rootline/core'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { layoutMap, litIn, pick, step, stopsIn, type View } from './layout.ts'
import { frac, histories, longHistory } from './testing.ts'

const NONE: ReadonlySet<number> = new Set()
const ids = (h: History) => Array.from({ length: h.size }, (_, i) => i)
/** 0 Start, 1 and 2 on Main, 3 branches from 1, 4 merges 3 into Main. */
function small() {
  let t = 0
  const h = new History('one two', { now: () => (t += 5000) })
  h.insert(7, ' a')
  h.insert(9, ' b')
  h.checkout(1)
  h.insert(0, 'X ')
  h.merge(2, 3)
  return h
}

describe('rows', () => {
  test('main is the top row, and lines on one row never overlap, connectors included', () => {
    fc.assert(fc.property(histories, (h) => {
      const l = layoutMap(h)
      expect(l.rowOf.get(0)).toBe(0)
      const used = new Map<string, number>()
      for (const line of h.lines()) {
        const row = l.rowOf.get(line)!
        expect(row).toBeLessThan(l.rows)
        const own = ids(h).filter((v) => h.lineOf(v) === line)
        const out = ids(h).filter((v) => h.version(v).parents[1] !== undefined && h.lineOf(h.version(v).parents[1]!) === line)
        for (let v = h.parent(line) ?? 0; v <= Math.max(...own, ...out); v++) {
          expect(used.get(`${row}:${v}`) ?? line).toBe(line)
          used.set(`${row}:${v}`, line)
        }
      }
    }), { numRuns: 300 })
  })

  test('links join each branch to its origin and each merge to its source', () => {
    expect(layoutMap(small()).links).toEqual([{ from: 1, to: 3, merge: false }, { from: 3, to: 4, merge: true }])
  })

  test('a finished row is used again', () => {
    const h = small() // the second line ends at version 4
    h.checkout(4); h.insert(0, 'a '); h.insert(0, 'b '); h.checkout(5); h.insert(0, 'c ')
    expect(h.lines().length).toBe(3)
    expect(layoutMap(h).rows).toBe(2)
  })
})

describe('stops', () => {
  const views = fc.record({ from: frac, px: fc.constantFrom(0.3, 1, 4, 9, 10, 40) })

  test('every version in view belongs to exactly one stop, and stops are at least 10 px apart', () => {
    fc.assert(fc.property(histories, views, frac, (h, w, k) => {
      const l = layoutMap(h)
      const view: View = { from: Math.floor(w.from * h.size), pxPerVersion: w.px, width: 300 }
      const keep = new Set([Math.floor(k * h.size)])
      const stops = stopsIn(l, view, keep)
      for (const v of ids(h)) {
        const x = (v - view.from) * view.pxPerVersion
        if (x < 0 || x > view.width) continue
        const mine = stops.filter((s) => s.versions.includes(v))
        expect(mine.length).toBe(1)
        if (keep.has(v)) expect(mine[0]!.versions).toEqual([v])
      }
      const free = stops.filter((s) => !keep.has(s.versions[0]!))
      for (const a of free) for (const b of free) if (a !== b && a.row === b.row) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(10 - 1e-6)
      for (const s of stops) for (const v of s.versions) expect(l.rowOf.get(h.lineOf(v))).toBe(s.row)
    }), { numRuns: 300 })
  })

  test('panning does not regroup stops', () => {
    const l = layoutMap(longHistory(400, 4))
    const groups = (from: number) => new Map(stopsIn(l, { from, pxPerVersion: 1.5, width: 300 }, NONE).map((s) => [s.versions[0]!, s.versions.length]))
    const a = groups(50)
    const b = groups(57.5)
    let both = 0
    for (const [first, count] of b) {
      if (first >= 200) continue // beyond the first view
      both++
      expect([first, a.get(first)]).toEqual([first, count])
    }
    expect(both).toBeGreaterThan(10)
  })
})

describe('picking', () => {
  const view: View = { from: 0, pxPerVersion: 40, width: 400 }

  test('the pointer stays on its line even when another line has a closer stop', () => {
    const h = small()
    const l = layoutMap(h)
    const stops = stopsIn(l, view, NONE)
    expect(pick(stops, view, 3 * 40, 0, 34)).toBe(2) // version 3 is exactly there, one row down
    expect(pick(stops, view, 3 * 40, 34, 34)).toBe(3)
  })

  test('inside a group it finds the version under the pointer', () => {
    const l = layoutMap(longHistory(400, 1))
    const far: View = { from: 0, pxPerVersion: 1, width: 400 }
    const stops = stopsIn(l, far, NONE)
    for (const x of [0, 37, 211, 399]) expect(pick(stops, far, x, 0, 34)).toBe(x)
  })

  test('nothing to pick from gives null', () => {
    expect(pick([], view, 0, 0, 34)).toBe(null)
  })
})

describe('steps', () => {
  test('along a line, between lines, and to the ends', () => {
    const l = layoutMap(small())
    const go = (id: number, dir: Parameters<typeof step>[2]) => step(l, id, dir)
    expect([go(2, 'back'), go(1, 'back'), go(0, 'back'), go(3, 'back')]).toEqual([1, 0, 0, 1])
    expect([go(0, 'forward'), go(2, 'forward'), go(4, 'forward'), go(3, 'forward')]).toEqual([1, 4, 4, 3])
    expect([go(2, 'down'), go(3, 'up'), go(0, 'up'), go(3, 'down')]).toEqual([3, 2, 0, 3])
    expect([go(3, 'start'), go(0, 'end')]).toEqual([0, 4])
  })

  test('always lead to a real version, and every row can be reached', () => {
    fc.assert(fc.property(histories, (h) => {
      const l = layoutMap(h)
      const seen = new Set([0])
      const todo = [0]
      while (todo.length) {
        const id = todo.pop()!
        for (const d of ['back', 'forward', 'up', 'down', 'start', 'end'] as const) {
          const to = step(l, id, d)
          expect(to).toBeGreaterThanOrEqual(0)
          expect(to).toBeLessThan(h.size)
          if (!seen.has(to)) { seen.add(to); todo.push(to) }
        }
      }
      const rows = new Set([...l.rowOf.values()])
      expect(new Set([...seen].map((v) => l.rowOf.get(h.lineOf(v))))).toEqual(rows)
    }), { numRuns: 200 })
  })
})

test('7,600 versions on 200 lines are laid out fast enough for every keystroke', () => {
  const h = longHistory(7600, 200)
  expect(h.lines().length).toBeGreaterThan(150)
  const median = (fn: () => unknown) => {
    const t = Array.from({ length: 21 }, () => { const s = performance.now(); fn(); return performance.now() - s })
    return t.sort((a, b) => a - b)[10]!
  }
  const l = layoutMap(h)
  expect(median(() => layoutMap(h))).toBeLessThan(10)
  for (const pxPerVersion of [0.15, 2, 40]) {
    expect(median(() => stopsIn(l, { from: 1000, pxPerVersion, width: 1200 }, NONE))).toBeLessThan(2)
  }
})

test('a stop is lit when any of its versions is', () => {
  const stop = { line: 0, row: 0, x: 0, versions: [4, 5, 6] }
  expect(litIn(stop, (v) => v === 5)).toBe(true)
  expect(litIn(stop, (v) => v === 7)).toBe(false)
})
