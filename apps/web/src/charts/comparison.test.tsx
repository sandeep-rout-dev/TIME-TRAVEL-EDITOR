// The charts show what was measured, all of it, and nothing else.
import { existsSync, readFileSync } from 'node:fs'
import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { Results, Run } from '../../../../packages/core/bench/compare/run.ts'
import { insert, tables } from '../../../../packages/core/bench/compare/report.ts'
import { MEASURES, METHOD_ORDER, say, summarise } from '../../../../packages/core/bench/compare/summary.ts'
import { Comparison, MEASURED } from './Comparison.tsx'

const file = (path: string) => new URL(`../../../../${path}`, import.meta.url)
const run = (x: number): Run => ({ calibration: [1, 1], editUs: 1e3 * (x + 1), bytes: x * 1000, openMs: x + 2, opened: 1, openNewestMs: x + 3, compareMs: x + 4, compared: 1, marked: 7, searchMs: x + 5, file: { plain: x * 2000, packed: x * 3000, long: x * 4000 }, answer: 'a' })
const made: Results = {
  machine: {},
  cells: ['essay', 'scattered'].flatMap((trace, t) => [100_000, 1_000_000].flatMap((size, s) => [100, 1000].flatMap((versions, v) => METHOD_ORDER.map((method, m) => {
    const tooBig = method === 'copies' && size === 1_000_000 && versions === 1000
    const x = 11 + 100 * t + 40 * s + 20 * v + 3 * m
    return { trace, size, versions, method, repeated: 0, disturbed: 0, runs: tooBig ? [] : [run(x), run(x + 1), run(x + 2)], ...(tooBig && { calculated: { bytes: 5e9, why: '' } }) }
  })))),
}
const summary = summarise(made)
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<svg.*?<\/svg>/gs, '').replace(/ <span class="block[^>]*>([^<]*)<\/span>/g, ' $1').replace(/<[^>]+>/g, '|')

test('the charts’ tables hold every measured value of what is chosen', () => {
  const html = text(renderToString(<Comparison data={summary} measures={['memory', 'open', 'packed']} />))
  for (const c of summary.cells.filter((c) => c.trace === 'essay' && c.size === 100_000)) for (const m of ['memory', 'open', 'packed'] as const) expect(html).toContain(`|${say(c, m)}|`)
})

test('what could not be built is named, not left out in silence', () => {
  const big = summarise({ ...made, cells: made.cells.filter((c) => c.size === 1_000_000) })
  expect(text(renderToString(<Comparison data={big} measures={['memory']} />))).toMatch(/Full copies not shown: all versions would need 5 GB \(calculated\)/)
})

test('nothing is drawn before anything was measured', () => {
  expect(renderToString(<Comparison data={{ machine: {}, cells: [] }} measures={['memory']} />)).toBe('')
})

test('the written tables hold every cell of every measure', () => {
  const md = tables(summary)
  for (const { title } of Object.values(MEASURES)) expect(md).toContain(`### ${title}`)
  for (const c of summary.cells) for (const m of Object.keys(MEASURES) as (keyof typeof MEASURES)[]) expect(md).toContain(say(c, m))
  expect(md.match(/^\| (Someone|Small)/gm)).toHaveLength(8 * Object.keys(MEASURES).length)
  const doc = 'before\n<!-- comparison: made by bench/compare/report.ts -->\nold\n<!-- end of comparison -->\nafter'
  const once = insert(doc, md)
  expect(once).not.toContain('old')
  expect(once.startsWith('before') && once.endsWith('after')).toBe(true)
  expect(insert(once, md)).toBe(once)
  expect(() => insert('no markers', md)).toThrow(/markers/)
})

test.skipIf(MEASURED.cells.length === 0)('the site and the docs hold the newest results', () => {
  expect(existsSync(file('packages/core/bench/compare/results.json'))).toBe(true)
  const newest = summarise(JSON.parse(readFileSync(file('packages/core/bench/compare/results.json'), 'utf8')) as Results)
  expect(MEASURED).toEqual(newest)
  const doc = readFileSync(file('docs/BENCHMARKS.md'), 'utf8').replace(/\r/g, '')
  expect(insert(doc, tables(newest))).toBe(doc)
})
