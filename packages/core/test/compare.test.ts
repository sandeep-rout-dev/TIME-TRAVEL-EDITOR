// The comparison in bench/compare must be fair: every method gives the same answers.
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { METHODS, type MethodName } from '../bench/compare/methods.ts'
import { essayTrace, scatteredTrace, type Trace } from '../bench/compare/traces.ts'
import { applyChanges } from '../src/index.ts'

/** Every version's text, worked out the slowest and plainest way. */
function truth(t: Trace): string[] {
  const texts = [t.start]
  for (const { parent, change: c } of t.steps) {
    const p = texts[parent]!
    expect(c.from <= c.to && c.to <= p.length && (c.to > c.from || c.text !== '')).toBe(true)
    texts.push(p.slice(0, c.from) + c.text + p.slice(c.to))
  }
  return texts
}

const count = (text: string, q: string) => {
  let n = 0
  for (let i = text.indexOf(q); i !== -1; i = text.indexOf(q, i + 1)) n++
  return n
}

const traces = fc.tuple(fc.constantFrom(essayTrace, scatteredTrace), fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 2, max: 400 }), fc.integer({ min: 1, max: 1e6 }))
  .map(([make, size, versions, seed]) => make(size, versions, seed))

describe.each(Object.keys(METHODS) as MethodName[])('%s', (name) => {
  test('opens, compares and searches every version exactly as the plain way does', () => {
    fc.assert(fc.property(traces, fc.integer({ min: 0, max: 1e6 }), (t, pick) => {
      const texts = truth(t)
      const m = METHODS[name]()
      m.start(t.start)
      for (const s of t.steps) m.edit(s.parent, s.change)
      texts.forEach((text, v) => expect(m.open(v)).toBe(text))
      const [a, b] = [pick % texts.length, (pick * 7919) % texts.length]
      expect(applyChanges(texts[a]!, texts[b]!, m.compare(a, b))).toBe(texts[b])
      const q = 'the'
      expect(m.count(q)).toEqual(texts.map((x) => count(x, q)))
    }), { numRuns: 60 })
  })
})

describe('traces', () => {
  test('are the same every time, and branch now and then', () => {
    const t = essayTrace(10_000, 3000, 1)
    expect(essayTrace(10_000, 3000, 1)).toEqual(t)
    expect(t.steps).toHaveLength(2999)
    expect(t.start).toHaveLength(10_000)
    const jumps = t.steps.filter((s, i) => s.parent !== i).length
    expect(jumps).toBeGreaterThan(2)
    expect(jumps).toBeLessThan(30)
    expect(scatteredTrace(10_000, 3000, 1).steps.filter((s, i) => s.parent !== i).length).toBeGreaterThan(2)
  })
  test('the essay is written with its own sentences, mostly a word at a time', () => {
    const essay = readFileSync(new URL('../bench/compare/essay.txt', import.meta.url), 'utf8')
    const t = essayTrace(2000, 2000, 3)
    const added = t.steps.map((s) => s.change.text).filter(Boolean)
    const words = added.filter((x) => /^\S+\s?$/.test(x)).length
    expect(words / added.length).toBeGreaterThan(0.6)
    const long = added.filter((x) => x.length > 40)
    expect(long.length).toBeGreaterThan(0)
    for (const x of long) expect(essay).toContain(x.trim())
    expect(t.steps.some((s) => s.change.to > s.change.from && s.change.text !== '')).toBe(true) // rewrites
  })
  test('scattered edits land all over the text', () => {
    const t = scatteredTrace(100_000, 1000, 2)
    const places = t.steps.map((s) => Math.floor(s.change.from / 10_000))
    expect(new Set(places).size).toBeGreaterThanOrEqual(9)
  })
})
