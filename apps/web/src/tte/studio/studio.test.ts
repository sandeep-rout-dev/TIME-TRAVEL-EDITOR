import fc from 'fast-check'
import { LineStory, Project } from '@rootline/core'
import { describe, expect, test } from 'vitest'
import { buildSample } from '../sample.ts'
import { Steps } from '../timeline/steps.ts'
import { graphOf } from './graph.ts'
import { ages, heat, pointsOf, since } from './lines.ts'
import { statsOf } from './stats.ts'

const NOON = new Date(2026, 0, 5, 12).getTime()
const MIN = 60_000
/** A project with a clock that is moved by hand. */
function timed(files: [string, string][] = [['a.js', 'one\ntwo\n']]) {
  const clock = { at: NOON }
  const p = new Project(files, { now: () => clock.at })
  const edit = (after: number, file: number, from: number, to: number, text: string) => {
    clock.at += after
    p.edit(file, [{ from, to, text }])
    p.seal()
  }
  return { p, clock, edit }
}

describe('statistics', () => {
  test('time counts work and short breaks, not long ones', () => {
    const { p, edit } = timed()
    edit(2 * MIN, 0, 0, 0, 'x')
    edit(3 * MIN, 0, 0, 0, 'y')
    edit(60 * MIN, 0, 0, 0, 'z')
    edit(MIN, 0, 0, 0, 'w')
    expect(statsOf(p).spent).toBe(6 * MIN)
  })

  test('written, deleted and what is left; text that was brought in is not counted as written', () => {
    const { p, edit } = timed([['a.js', 'imported']])
    edit(MIN, 0, 0, 0, 'hello ')
    edit(MIN, 0, 0, 2, '')
    const s = statsOf(p)
    expect(s).toMatchObject({ written: 6, deleted: 2, kept: 4, steps: 2 })
    p.remove([0])
    expect(statsOf(p).kept).toBe(0)
  })

  test('days are the days here, with the empty ones between them', () => {
    const { p, edit } = timed()
    edit(MIN, 0, 0, 0, 'abc')
    edit(3 * 24 * 60 * MIN, 0, 0, 0, 'de')
    const { days, hours } = statsOf(p)
    expect(days.map((d) => d.written)).toEqual([3, 0, 0, 2])
    expect(new Date(days[0]!.day).getHours()).toBe(0)
    expect(hours[12]).toBe(2)
    expect(hours.reduce((a, b) => a + b)).toBe(2)
  })

  test('a gap of years does not make thousands of days', () => {
    const { p, edit } = timed()
    edit(MIN, 0, 0, 0, 'abc')
    edit(900 * 24 * 60 * MIN, 0, 0, 0, 'de')
    const { days, unit } = statsOf(p)
    expect(days.length).toBeLessThanOrEqual(62)
    expect(unit).toBe('month')
    expect(days.reduce((n, d) => n + d.written, 0)).toBe(5)
    expect(statsOf(p).cut).toBe(false)
    edit(3000 * 24 * 60 * MIN, 0, 0, 0, 'f')
    expect(statsOf(p)).toMatchObject({ cut: true, written: 6 })
  })

  test('files that changed most come first, under their last name', () => {
    const { p, edit } = timed([['a.js', ''], ['b.js', '']])
    edit(MIN, 1, 0, 0, 'abc')
    edit(MIN, 1, 0, 0, 'abc')
    edit(MIN, 0, 0, 0, 'x')
    p.rename(1, 'c.js')
    expect(statsOf(p).files.map((f) => [f.path, f.steps, f.written])).toEqual([['c.js', 2, 6], ['a.js', 1, 1]])
  })

  test('an empty project', () => {
    expect(statsOf(new Project())).toMatchObject({ spent: 0, written: 0, kept: 0, steps: 0, files: [] })
  })

  test('for random work nothing is left that was not written', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.nat(30), fc.nat(10), fc.string({ maxLength: 6 }), fc.nat(9)), { maxLength: 40 }), (all) => {
      const { p, edit } = timed()
      for (const [from, len, text, back] of all) {
        const n = p.text(0).length
        const at = Math.min(from, n)
        if (at + len <= n || text) edit(1000, 0, at, Math.min(n, at + len), text)
        if (back === 0) p.checkout(Math.floor(p.size / 2))
        if (back === 1) p.restore(0)
      }
      const s = statsOf(p)
      expect(s.kept).toBeGreaterThanOrEqual(0)
      expect(s.kept).toBeLessThanOrEqual(s.written)
    }))
  })
})

describe('the branch graph', () => {
  test('the sample: main and heap, which left it', () => {
    const p = buildSample(NOON)
    const { rows, lanes } = graphOf(p, new Steps(p))
    expect(lanes).toBe(2)
    expect(rows.map((r) => r.group.last)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
    expect(rows.map((r) => r.lane)).toEqual([0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0])
    expect(rows.find((r) => r.group.last === 7)).toMatchObject({ up: false, down: true, through: [0] })
    expect(rows.find((r) => r.group.last === 5)).toMatchObject({ through: [1] })
    expect(rows.find((r) => r.group.last === 4)).toMatchObject({ forks: [1], through: [] })
    expect(rows.at(-1)).toMatchObject({ up: true, down: false })
  })

  test('a merge reaches down to the branch it took in', () => {
    const p = buildSample(NOON)
    p.merge(p.planMerge(7), new Map(p.planMerge(7).files.map((f) => [f.file, { text: f.text?.conflicts.map(() => 'ours' as const) ?? [] }])))
    const { rows } = graphOf(p, new Steps(p))
    expect(rows[0]).toMatchObject({ merged: 1, lane: 0 })
    expect(rows[1]!.through).toEqual([1])
    expect(rows.find((r) => r.group.last === 7)).toMatchObject({ up: true })
  })

  test('two lines never share a lane in one row, and every line reaches where it left', () => {
    fc.assert(fc.property(fc.array(fc.nat(1000), { maxLength: 60 }), (jumps) => {
      const { p, edit } = timed()
      for (const j of jumps) {
        if (j % 3 === 0) p.checkout(j % p.size)
        edit(5 * MIN, 0, 0, 0, 'x')
      }
      const { rows, lanes } = graphOf(p, new Steps(p))
      expect(rows.length).toBe(new Steps(p).groups.length)
      let open = new Set<number>()
      for (const r of rows) {
        expect(new Set([r.lane, ...r.through]).size).toBe(r.through.length + 1)
        for (const l of [r.lane, ...r.through, ...r.forks]) expect(l).toBeLessThan(lanes)
        // Whatever comes in from the row above goes on, ends in a fork, or is this row's own line.
        expect(new Set([...r.through, ...r.forks, ...(r.up ? [r.lane] : [])])).toEqual(open)
        open = new Set([...r.through, ...(r.down ? [r.lane] : [])])
      }
      expect(open.size).toBe(0)
    }))
  })
})

describe('lines', () => {
  test('the points of a file, oldest first, each version once', () => {
    const p = buildSample(NOON)
    const steps = new Steps(p)
    expect(pointsOf(steps, 0, 11).map((x) => x.moment)).toEqual([0, 2, 3, 8, 9, 11])
    expect(pointsOf(steps, 0, 7).map((x) => x.moment)).toEqual([0, 2, 3, 6, 7])
    expect(pointsOf(steps, 1, 0)).toEqual([])
  })

  test('the heat of a line is how often it changed since a time', () => {
    const { p, edit } = timed([['a.js', 'let x = 1\nlet y = 1\n']])
    edit(MIN * 10, 0, 8, 9, '2')
    edit(MIN * 10, 0, 8, 9, '3')
    edit(MIN * 10, 0, 18, 19, '5')
    const steps = new Steps(p)
    const story = new LineStory(p.history(0), pointsOf(steps, 0, p.head.id))
    story.advance()
    expect(heat(p, story.lines, 0)).toEqual([2, 1, 0])
    expect(heat(p, story.lines, NOON + 15 * MIN)).toEqual([1, 1, 0])
  })

  test('the filters end where people expect it', () => {
    const now = new Date(2026, 0, 7, 15, 30).getTime() // a Wednesday
    expect(since('all', now)).toBe(0)
    expect(since('hour', now)).toBe(now - 60 * MIN)
    expect(since('today', now)).toBe(new Date(2026, 0, 7).getTime())
    expect(since('week', now)).toBe(new Date(2026, 0, 1).getTime())
    expect(since('month', now)).toBe(new Date(2025, 11, 9).getTime())
  })

  test('ages go from the oldest to the newest writing in the file', () => {
    expect(ages([5, 5, 9, 1], 5)).toEqual(new Map([[1, 0], [5, 2], [9, 4]]))
    expect(ages([7], 5)).toEqual(new Map([[7, 4]]))
    expect(ages(Array.from({ length: 50 }, (_, i) => i), 5).get(49)).toBe(4)
  })
})
