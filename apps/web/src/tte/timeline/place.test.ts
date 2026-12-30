import { groupSteps, Project } from '@rootline/core'
import { expect, test } from 'vitest'
import { buildSample } from '../sample.ts'
import { describe as say } from './describe.ts'
import { Steps } from './steps.ts'
import { nearest, place, ticks, zoomLimits } from './place.ts'

const sample = buildSample(new Date(2026, 0, 1, 12).getTime())
const at = (p: Project, width = 900, zoom = 1) => place(p, groupSteps(p), width, zoom)

test('points stand in the order of time, inside the width, with branches on rows of their own', () => {
  const l = at(sample)
  expect(l.points).toHaveLength(12)
  const xs = l.points.map((p) => p.x)
  expect(xs).toEqual([...xs].sort((a, b) => a - b))
  expect(l.width).toBe(900)
  expect(xs[0]).toBeGreaterThan(0)
  expect(xs.at(-1)).toBeLessThan(900 - 80)
  expect(l.rows).toBe(2)
  expect(l.lines.map((x) => [x.name, x.row, x.fork])).toEqual([['main', 0, null], ['heap', 1, 4]])
})

test('zooming in makes it wider, zooming out never narrower than the window', () => {
  expect(at(sample, 900, 3).width).toBeGreaterThan(1500)
  const p = new Project([['a.js', '']], { now: () => (time += 120_000) })
  for (let i = 0; i < 300; i++) { p.edit(0, [{ from: 0, to: 0, text: 'word' }]) }
  const long = at(p)
  expect(long.width).toBeGreaterThan(900)
  const [least] = zoomLimits(groupSteps(p), 900)
  expect(at(p, 900, least).width).toBeCloseTo(900, 0)
})
let time = 0

test('the pointer finds the nearest step on the row it is over, and the main line before a fork', () => {
  const l = at(sample)
  for (const p of l.points) expect(nearest(l, p.x, p.row)).toBe(p.group.last)
  const heap = l.points.find((p) => p.row === 1)!
  expect(nearest(l, l.points[1]!.x, 1)).toBe(l.points[1]!.group.last)
  expect(nearest(l, heap.x + 1, 1)).toBe(heap.group.last)
  expect([nearest(l, -50, 0), nearest(l, 5000, 0)]).toEqual([0, 11])
  // Far right of the end of heap, its row is empty: the main line goes on there.
  expect(nearest(l, l.points.at(-1)!.x, 1)).toBe(11)
})

test('single steps lie between the points', () => {
  time = 0
  const p = new Project([['a.js', '']], { now: () => (time += 100) })
  for (const ch of 'a b c d e') p.edit(0, [{ from: 0, to: 0, text: ch }])
  const l = at(p)
  expect(l.points).toHaveLength(2)
  const xs = Array.from({ length: p.size }, (_, id) => l.xOf(id))
  expect(new Set(xs).size).toBe(p.size)
  expect(xs).toEqual([...xs].sort((a, b) => a - b))
  expect(nearest(l, xs[4]!, 0)).toBe(4)
})

test('times are written where there is room, with the day when it changes', () => {
  const t = ticks(at(sample), new Date(2026, 0, 1, 13).getTime())
  expect(t.length).toBeGreaterThan(3)
  for (let i = 1; i < t.length; i++) expect(t[i]!.x - t[i - 1]!.x).toBeGreaterThanOrEqual(80)
  expect(t[0]!.text).toMatch(/^\d/)
  expect(ticks(at(sample), new Date(2026, 0, 3).getTime())[0]!.text).toMatch(/Jan|1/)
})

test('every kind of step is said in words', () => {
  time = 0
  const p = new Project([['a.js', 'x']], { now: () => (time += 1000) })
  p.edit(0, [{ from: 0, to: 0, text: 'y' }]); p.create('lib/b.js'); p.rename(0, 'lib/a.js'); p.moveFolder('lib', 'src'); p.remove([1]); p.restore(0)
  expect(groupSteps(p).map((g) => say(p, g))).toEqual(['Started with a.js', 'Edited a.js', 'Created b.js', 'Renamed a.js to lib/a.js', 'Moved 2 files', 'Deleted b.js', 'Restored a.js'])
})

test('the state before a group is what its changes are measured against', () => {
  const s = new Steps(sample)
  expect(s.since(0)).toBe(null)
  expect([s.since(5), s.of(5).last]).toEqual([4, 5])
  expect(s.chain(7).map((g) => g.last)).toEqual([7, 6, 4, 3, 2, 1, 0])
})

test('moving by points and by single steps, along the way to where work goes on', () => {
  const s = new Steps(sample) // the main line is 0-5 and 8-11, heap is 6-7, live is 11
  expect([s.go(11, -1), s.go(8, -1), s.go(0, -1)]).toEqual([10, 5, null])
  expect([s.go(4, 1), s.go(5, 1), s.go(11, 1)]).toEqual([5, 8, null]) // from the fork towards live, not into heap
  expect([s.go(6, 1), s.go(7, 1), s.go(6, -1)]).toEqual([7, null, 4])
  time = 0
  const p = new Project([['a.js', ''], ['b.js', '']], { now: () => (time += 100) })
  for (const f of [0, 1, 0]) for (const ch of 'a b c') p.edit(f, [{ from: 0, to: 0, text: ch }])
  const t = new Steps(p)
  expect(t.groups).toHaveLength(4)
  expect([t.go(p.head.id, -1, { single: true }), t.go(p.head.id, -1)]).toEqual([p.head.id - 1, 10])
  expect([t.go(12, -1), t.go(12, 1)]).toEqual([10, 15]) // from the middle of a point to its ends
  expect(t.go(p.head.id, -1, { file: 0 })).toBe(5) // skips what happened to the other file
})

test('playing goes through every step, and a long history in about a minute', () => {
  const s = new Steps(sample)
  expect(s.route(0, 1).map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 8, 9, 10, 11])
  expect(s.route(6, -1).map((r) => r.id)).toEqual([4, 3, 2, 1, 0])
  time = 0
  const p = new Project([['a.js', '']], { now: () => (time += 2000) })
  for (let i = 0; i < 8000; i++) p.edit(0, [{ from: 0, to: 0, text: 'word' }])
  const long = new Steps(p).route(0, 1)
  expect(long.reduce((ms, r) => ms + r.wait, 0)).toBeLessThan(70_000)
  expect(long.at(-1)!.id).toBe(p.head.id)
})
