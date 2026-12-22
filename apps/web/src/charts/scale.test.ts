import { describe, expect, test } from 'vitest'
import type { Results, Run } from '../../../../packages/core/bench/compare/run.ts'
import { formatBytes, formatMs, say, summarise } from '../../../../packages/core/bench/compare/summary.ts'
import { logScale, seriesOf, spread } from './scale.ts'

describe('a scale where each step is ten times the last', () => {
  test('puts its ends and its powers of ten in the right places', () => {
    const s = logScale([1, 1000], [0, 300])
    expect([s(1), s(10), s(100), s(1000)]).toEqual([0, 100, 200, 300])
    expect(s.ticks).toEqual([1, 10, 100, 1000])
  })
  test('widens to whole powers of ten, so ticks are round', () => {
    const s = logScale([3, 4500], [0, 400])
    expect(s.ticks).toEqual([1, 10, 100, 1000, 10_000])
    expect(s(1)).toBe(0)
    expect(s(10_000)).toBe(400)
  })
  test('a range of one value still has room', () => {
    expect(logScale([50, 50], [0, 100]).ticks).toEqual([10, 100])
  })
  test('zero and below cannot be shown, and say so', () => {
    expect(() => logScale([0, 10], [0, 1])).toThrow(RangeError)
  })
})

test('numbers read the way people write them', () => {
  expect([formatBytes(950), formatBytes(12_600_000), formatBytes(1e9), formatBytes(7.6e9)]).toEqual(['950 bytes', '12.6 MB', '1 GB', '7.6 GB'])
  expect([formatMs(0.0004), formatMs(0.001), formatMs(0.012), formatMs(3.25), formatMs(840), formatMs(4483)]).toEqual(['0.4 µs', '1 µs', '0.012 ms', '3.3 ms', '840 ms', '4.5 s'])
})

test('labels at the ends of lines are pushed apart, in order, never off the chart', () => {
  expect(spread([100, 104, 300, 102], 14, [0, 310])).toEqual([88, 116, 300, 102])
  const tight = spread([5, 6, 7], 14, [0, 400])
  expect(tight).toEqual([7, 21, 35])
})

const run = (bytes: number, openMs: number): Run => ({ calibration: [1, 1], editUs: 1, bytes, openMs, opened: 1, openNewestMs: 1, compareMs: 1, compared: 1, marked: 7, searchMs: 1, file: { plain: 1, packed: 1, long: 1 }, answer: 'a' })
const results: Results = {
  machine: {},
  cells: [
    { trace: 'essay', size: 1000, versions: 10, method: 'ours', runs: [run(10, 1), run(30, 3), run(20, 2)], repeated: 0, disturbed: 0 },
    { trace: 'essay', size: 1000, versions: 100, method: 'ours', runs: [run(100, 1)], repeated: 0, disturbed: 0 },
    { trace: 'essay', size: 1000, versions: 100, method: 'copies', runs: [], repeated: 0, disturbed: 0, calculated: { bytes: 5e9, why: 'too big' } },
    { trace: 'scattered', size: 1000, versions: 10, method: 'ours', runs: [run(99, 9)], repeated: 0, disturbed: 0 },
  ],
}

test('series take medians and ranges from the results, and mark what was worked out', () => {
  const summary = summarise(results)
  const s = seriesOf(summary, { trace: 'essay', size: 1000, measure: 'memory' })
  expect(s.find((x) => x.method === 'ours')!.points).toEqual([
    { versions: 10, value: 20, low: 10, high: 30, calculated: false },
    { versions: 100, value: 100, low: 100, high: 100, calculated: false },
  ])
  expect(s.find((x) => x.method === 'copies')!.points).toEqual([{ versions: 100, value: 5e9, low: 5e9, high: 5e9, calculated: true }])
  expect(seriesOf(summary, { trace: 'essay', size: 1000, measure: 'open' }).find((x) => x.method === 'copies')!.points).toEqual([])
})

test('results are said with their range, and what is missing says why', () => {
  const [a, b, c] = summarise(results).cells
  expect([say(a, 'memory'), say(b, 'memory'), say(c, 'memory'), say(c, 'open'), say(undefined, 'open')])
    .toEqual(['20 bytes (10 bytes to 30 bytes)', '100 bytes', '5 GB (calculated)', '–', '–'])
  const slow = { ...results.cells[0]!, over: 'over 240 s' }
  expect(say(summarise({ machine: {}, cells: [slow] }).cells[0], 'open')).toBe('over 240 s')
})
