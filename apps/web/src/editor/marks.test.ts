import { History } from '@rootline/core'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { play, scenario } from '../../../../packages/core/test/scenario.ts'
import { buildSample } from '../features/sample.ts'
import { ageSpans, ageStep } from './marks.ts'

describe('word ages', () => {
  test('five steps by how many versions ago, then plain', () => {
    const steps = [0, 1, 3, 4, 15, 16, 63, 64, 255, 256, 9999].map((ago) => ageStep(10_000, 10_000 - ago))
    expect(steps).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5, null, null])
  })
  test('words keep the line that wrote them after a merge', () => {
    const h = buildSample()
    const text = h.text()
    const lineOf = (word: string) => {
      const at = text.indexOf(word)
      return ageSpans(h, h.head.id, at, at + word.length).map((s) => h.lineName(s.line))
    }
    expect(lineOf('Mara laughed')).toEqual(['Mara laughs'])
    expect(lineOf('a radio')).toEqual(['Main'])
  })
  test('plain text is left out, and neighbours that look alike are one span', () => {
    let t = 0
    const h = new History('old ', { now: () => (t += 5000) })
    for (let i = 0; i < 300; i++) h.insert(h.head.rope.length, 'x ')
    const spans = ageSpans(h, h.head.id, 0, h.head.rope.length)
    expect(spans).toHaveLength(5)
    expect(spans[0]!.from).toBe(4 + 2 * (300 - 256))
  })
  test('spans are in order, inside the range, and agree with who wrote each character', () => {
    const frac = fc.double({ min: 0, max: 0.9999, noNaN: true })
    fc.assert(fc.property(scenario.map((s) => play(s)), frac, frac, (h, x, y) => {
      const id = Math.floor(x * h.size)
      const rope = h.version(id).rope
      const from = Math.floor(y * rope.length)
      let end = from
      for (const s of ageSpans(h, id, from, rope.length)) {
        expect(s.from).toBeGreaterThanOrEqual(end)
        expect(s.to).toBeGreaterThan(s.from)
        end = s.to
        for (let i = s.from; i < s.to; i++) expect([h.lineOf(rope.originAt(i)), ageStep(id, rope.originAt(i))]).toEqual([s.line, s.step])
      }
      expect(end).toBeLessThanOrEqual(rope.length)
    }), { numRuns: 200 })
  })
})
