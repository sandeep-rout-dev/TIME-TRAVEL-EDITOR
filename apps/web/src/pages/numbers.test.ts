// No page may show a number that was not measured.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { NUMBERS } from './numbers.ts'

const doc = readFileSync(new URL('../../../../docs/BENCHMARKS.md', import.meta.url), 'utf8')
const section = (heading: string) => doc.split(/^## /m).find((s) => s.startsWith(`${heading}\n`))

test.each(NUMBERS)('$value is in the benchmarks', ({ value, facts, source }) => {
  const text = section(source)
  expect(text, `no section “${source}”`).toBeDefined()
  for (const fact of [value, ...facts]) expect(text).toContain(fact)
})
