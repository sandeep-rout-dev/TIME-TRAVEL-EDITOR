// No page may show a number that was not measured.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { draw, paths } from '../render.tsx'
import { LIMIT } from '../tte/run/protocol.ts'
import { NUMBERS, TABLES } from './numbers.ts'

const doc = readFileSync(new URL('../../../../docs/BENCHMARKS.md', import.meta.url), 'utf8').replace(/\*\*/g, '')
/** Whether the text has this figure as a whole: “2 ms” is not in “1.2 ms”. */
const has = (text: string, figure: string) => new RegExp(`(?<![\\d.,–])${figure.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d–]|[.,]\\d)`).test(text)
const section = (heading: string) => doc.split(/^## /m).find((s) => s.startsWith(`${heading}\n`))

test.each(NUMBERS)('$value is in the benchmarks', ({ value, facts, source }) => {
  const text = section(source)
  expect(text, `no section “${source}”`).toBeDefined()
  for (const fact of [value, ...facts]) expect(has(text!, fact), fact).toBe(true)
})

describe.each(TABLES)('table “$title”', ({ rows, source }) => {
  test.each(rows)('%s: %s', (_what, value) => {
    expect(section(source), `no section “${source}”`).toBeDefined()
    expect(has(section(source)!, value)).toBe(true)
  })
})

test.each(paths)('every measurement in the text of %s is in the benchmarks', (path) => {
  // Marks on a chart's scale are not measurements; its table is checked.
  const text = draw(path).html.replace(/<svg.*?<\/svg>/gs, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ')
  const found = text.match(/\d[\d.,]*(–\d[\d.,]*)?\s?(ms|µs|KB|MB|GB|seconds)(?![a-z])/g) ?? []
  // Settings are choices, not measurements. They are listed here so that nothing else slips by.
  const settings = ['500 ms', '3 seconds', '4 ms', '8 ms', '16 ms', '1 MB', '60 seconds', `${LIMIT / 1000} seconds`]
  expect(found.filter((f) => !settings.includes(f) && !has(doc, f))).toEqual([])
})

test('pages have one main heading, and no heading skips a level', () => {
  for (const path of paths) {
    const levels = [...draw(path).html.matchAll(/<h([1-6])/g)].map((m) => Number(m[1]))
    expect(levels.filter((l) => l === 1)).toHaveLength(1)
    levels.forEach((l, i) => expect(l).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1))
  }
})
