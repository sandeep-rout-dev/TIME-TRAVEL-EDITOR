// A line is a branch as the map draws it. Its identity must never change as history grows.
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { exportHistory, History, HistoryWriter, importHistory, loadHistory } from '../src/index.ts'
import { play, scenario } from './scenario.ts'

const still = (text: string) => new History(text, { now: () => 0 })
const lines = (h: History) => Array.from({ length: h.size }, (_, v) => h.lineOf(v))

function merged(): History {
  const h = still('one two')
  h.insert(0, 'A ')
  h.checkout(0)
  h.insert(7, ' B')
  h.merge(2, 1)
  return h
}

describe('lines', () => {
  test('the first child continues the line and later children start new ones', () => {
    const h = still('a')
    h.insert(1, 'b ')
    h.checkout(0)
    h.insert(1, 'c ')
    h.checkout(1)
    h.insert(3, 'd ')
    expect(lines(h)).toEqual([0, 0, 2, 0])
    expect(h.lines()).toEqual([0, 2])
  })

  test('a merge stays on the line it was merged into and is not a child of the other side', () => {
    const h = merged()
    expect(h.lineOf(3)).toBe(2)
    h.checkout(1)
    h.insert(0, 'Z ')
    expect(h.lineOf(4)).toBe(0) // version 1 had no child of its own yet
  })

  test('existing versions keep their line as the history grows', () => {
    fc.assert(fc.property(scenario, (s) => {
      const all = lines(play(s))
      const half = lines(play({ ...s, steps: s.steps.slice(0, s.steps.length >> 1) }))
      expect(all.slice(0, half.length)).toEqual(half)
      for (const [v, line] of all.entries()) expect(all[line]).toBe(line <= v ? line : NaN)
    }), { numRuns: 200 })
  })

  test('asking for an unknown version throws', () => {
    expect(() => still('').lineOf(5)).toThrow(RangeError)
  })
})

describe('line names', () => {
  test('lines have default names until they are renamed', () => {
    const h = merged()
    h.checkout(0)
    h.insert(0, 'C ')
    expect(h.lines().map((l) => h.lineName(l))).toEqual(['Main', 'Branch 2', 'Branch 3'])
    h.nameLine(2, '  Ending  ')
    expect(h.lines().map((l) => h.lineName(l))).toEqual(['Main', 'Ending', 'Branch 3'])
    expect([...h.lineNames]).toEqual([[2, 'Ending']])
    h.nameLine(2, ' ')
    expect(h.lineName(2)).toBe('Branch 2')
    expect(h.lineNames.size).toBe(0)
  })

  test('only a line can be named', () => {
    expect(() => merged().nameLine(1, 'x')).toThrow(RangeError)
    expect(() => merged().lineName(3)).toThrow(RangeError)
  })

  test('names survive saving and exporting', () => {
    const h = merged()
    h.nameLine(0, 'Draft')
    h.nameLine(2, 'Ending')
    const b = new HistoryWriter(h).collect()
    expect(b.lineNames).toEqual([[0, 'Draft'], [2, 'Ending']])
    const loaded = loadHistory({ ...b, maxLeaf: h.maxLeaf }).history
    expect([...loaded.lineNames]).toEqual(b.lineNames)
    expect(lines(loaded)).toEqual(lines(h))
    expect([...importHistory(exportHistory(h, 't')).history.lineNames]).toEqual(b.lineNames)
  })

  test('files from before line names still open', () => {
    const { lineNames: _, ...old } = JSON.parse(exportHistory(merged(), 't'))
    expect(importHistory(JSON.stringify(old)).history.size).toBe(4)
  })

  test('invalid names, and names of lines that were lost, are ignored', () => {
    const b = new HistoryWriter(merged()).collect()
    const load = (lineNames: unknown, versions = b.versions) =>
      [...loadHistory({ ...b, versions, maxLeaf: 256, lineNames: lineNames as [number, string][] }).history.lineNames]
    expect(load([[2, 'ok'], [1, 'not a line'], [99, 'gone'], ['0', 'x'], [0, 5], [0, ' '], null, 7])).toEqual([[2, 'ok']])
    expect(load('nonsense')).toEqual([])
    expect(load([[0, 'Main draft'], [2, 'Ending']], b.versions.slice(0, 2))).toEqual([[0, 'Main draft']])
  })
})
