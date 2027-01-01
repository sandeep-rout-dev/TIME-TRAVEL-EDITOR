import fc from 'fast-check'
import { expect, test } from 'vitest'
import { History, LineStory, type StoryPoint } from '../src/index.ts'

const line = fc.constantFrom('', 'a', 'b', 'let x = 1', 'let x = 2', 'return x', 'return x + 1', '}')

/**
 * A history that had the given texts, one after another, and the version of each. Replacing an
 * empty text by an empty one makes no new version, so a number can come twice.
 */
function written(texts: readonly string[]): { h: History; points: StoryPoint[] } {
  const h = new History(texts[0], { now: () => 0 })
  const points = texts.map((t, i): StoryPoint => {
    if (i > 0) {
      h.replace(0, h.text().length, t)
      h.seal()
    }
    return { version: h.head.id, moment: i * 10 }
  })
  return { h, points }
}
function told(texts: readonly string[], pictures: number[] = []): LineStory {
  const { h, points } = written(texts)
  const s = new LineStory(h, points, pictures)
  expect(s.advance()).toBe(true)
  return s
}
const lost = (s: LineStory) => s.gone().map((g) => [g.before, g.text, g.moment])

test('a line that is rewritten a little stays the same line', () => {
  const s = told(['const a = 1\nconst b = 2', 'const a = 1\nconst b = 3', 'const a = 1\nconst total = 3\nconst b = 3'])
  expect(s.lines.map((l) => [l.born, l.changed])).toEqual([[0, []], [20, []], [0, [10]]])
  expect(lost(s)).toEqual([])
})

test('a line that shares little with the new one is gone, and the other is new', () => {
  const s = told(['one two three\nkeep', 'something else entirely\nkeep'])
  expect(s.lines.map((l) => l.born)).toEqual([10, 0])
  expect(lost(s)).toEqual([[0, ['one two three'], 10]])
})

test('deleted lines are kept together, and move with the text around them', () => {
  const s = told(['a1\nb1\nc1\nd1', 'a1\nd1', 'new\na1\nd1', 'new\na1\nd1\nlast'])
  expect(lost(s)).toEqual([[2, ['b1', 'c1'], 10]])
})

test('deleted from the end, and from a text that is empty now', () => {
  expect(lost(told(['a1\nb1', 'a1']))).toEqual([[1, ['b1'], 10]])
  expect(lost(told(['a1\nb1', '']))).toEqual([[0, ['a1', 'b1'], 10]])
})

test('lines that are back again are not called deleted', () => {
  expect(lost(told(['a1\nb1\nc1', 'a1\nc1', 'a1\nb1\nc1']))).toEqual([])
  expect(lost(told(['a1\nb1\nc1', 'a1\nc1', '  b1\na1\nc1']))).toEqual([])
})

test('a block stays whole although its bracket is also found elsewhere', () => {
  expect(lost(told(['f() {\n  one\n}\ng() {\n  two\n}', 'f() {\n  one\n}']))).toEqual([[3, ['g() {', '  two', '}'], 10]])
  expect(lost(told(['a1\n}\nb1\n}', 'a1\nb1\n}']))).toEqual([]) // a bracket alone says nothing
})

test('a block deleted twice is there once, as it went last', () => {
  expect(lost(told(['a1\nb1\nc1', 'a1\nc1', 'a1\nb1\nc1', 'a1\nc1']))).toEqual([[1, ['b1'], 30]])
})

test('a line that is there twice and goes once is deleted', () => {
  expect(lost(told(['@Test\none()\n@Test\ntwo()', '@Test\none()']))).toEqual([[2, ['@Test', 'two()'], 10]])
})

test('of a block that is partly back, only the rest is shown, and never twice', () => {
  expect(lost(told(['top\nalpha\nbeta\nend', 'top\nend', 'top\nalpha\nbeta\nend', 'top\nbeta\nend']))).toEqual([[1, ['alpha'], 30]])
  const two = 'a() {\n  one\n}\nb() {\n  two\n}'
  expect(lost(told([`${two}\nend`, 'end', 'a() {\n  one\n}\nend']))).toEqual([[3, ['b() {', '  two', '}'], 10]])
  expect(lost(told([`${two}\nend`, 'end', 'b() {\n  two\n}\nend']))).toEqual([[0, ['a() {', '  one', '}'], 10]])
})

test('going on from an earlier story gives the same as reading everything', () => {
  fc.assert(fc.property(fc.array(fc.array(line, { minLength: 1, maxLength: 9 }).map((l) => l.join('\n')), { minLength: 2, maxLength: 9 }), fc.nat(8), fc.boolean(), (texts, cut, grown) => {
    const { h, points } = written(texts)
    const n = 1 + (cut % (texts.length - 1))
    // The last point may have grown since: then it has another version.
    const early = points.slice(0, n)
    if (grown) early[n - 1] = { version: 0, moment: early[n - 1]!.moment }
    const first = new LineStory(h, early)
    first.advance()
    const was = [structuredClone(first.lines), first.gone()]
    const on = first.goOn(points)
    expect(on.done).toBeGreaterThanOrEqual(n - 1)
    on.advance()
    const whole = new LineStory(h, points)
    whole.advance()
    expect([on.lines, on.gone()]).toEqual([whole.lines, whole.gone()])
    expect([first.lines, first.gone()]).toEqual(was)
  }))
  const { h } = written(['a', 'b'])
  expect(new LineStory(h, [{ version: 0, moment: 0 }]).goOn([{ version: 1, moment: 5 }]).done).toBe(0)
})

test('going back and forth between moments never leaves a trace', () => {
  fc.assert(fc.property(fc.array(fc.array(line, { minLength: 1, maxLength: 9 }).map((l) => l.join('\n')), { minLength: 2, maxLength: 9 }), fc.array(fc.nat(8), { maxLength: 8 }), (texts, stops) => {
    const { h, points } = written(texts)
    let s = new LineStory(h, points)
    s.advance()
    for (const stop of stops) {
      const some = points.slice(0, stop % (points.length + 1))
      s = s.goOn(some)
      s.advance()
      const whole = new LineStory(h, some)
      whole.advance()
      expect([s.lines, s.gone()]).toEqual([whole.lines, whole.gone()])
    }
  }))
})

test('a very large deletion', () => {
  const s = told([`top\n${Array.from({ length: 180_000 }, (_, i) => `l${i}`).join('\n')}\nend`, 'top\nend', 'top\nmore\nend'])
  expect(s.gone()[0]!.text.length).toBe(180_000)
})

test('empty lines alone are not worth showing', () => {
  expect(lost(told(['a1\n\n\nb1', 'a1\nb1']))).toEqual([])
  expect(lost(told(['a1\nx1\n\ny1\nb1', 'a1\nb1']))).toEqual([[1, ['x1', '', 'y1'], 10]])
})

test('what was deleted at different moments at one place stays in order', () => {
  expect(lost(told(['a1\nb1\nc1\nd1', 'a1\nc1\nd1', 'a1\nd1']))).toEqual([[1, ['b1'], 10], [1, ['c1'], 20]])
  expect(lost(told(['a1\nb1\nc1\nd1', 'a1\nb1\nd1', 'a1\nd1']))).toEqual([[1, ['b1'], 20], [1, ['c1'], 10]])
})

test('pictures hold when each line was last written, for the moments asked for', () => {
  const texts = ['a1\nb1', 'a1\nb1\nc1', 'a1\nb1 more\nc1']
  const { h, points } = written(texts)
  const s = new LineStory(h, points.map((p, i) => ({ ...p, moment: i })), [0, 2])
  s.advance()
  expect(s.pictures.map((p) => [p.at, [...p.written], [...p.ids]])).toEqual([[0, [0, 0], [0, 1]], [2, [0, 2, 1], [0, 1, 2]]])
})

test('works in slices, and gives the same in the end', () => {
  const texts = Array.from({ length: 40 }, (_, i) => Array.from({ length: i + 1 }, (_, k) => `line ${k} ${k % 7 === i % 7 ? i : ''}`).join('\n'))
  const { h, points } = written(texts)
  const s = new LineStory(h, points)
  let slices = 0
  while (!s.advance(0)) {
    slices++
    expect(s.done).toBeGreaterThan(0)
  }
  expect(slices).toBeGreaterThan(5)
  const whole = new LineStory(h, points)
  whole.advance()
  expect(s.lines).toEqual(whole.lines)
  expect(s.gone()).toEqual(whole.gone())
})

test('a text that stays empty', () => {
  expect(told(['', '', 'a', '']).lines.length).toBe(1)
})

test('for any texts: a line for every line, and times in order', () => {
  fc.assert(fc.property(fc.array(fc.array(line, { minLength: 1, maxLength: 9 }).map((l) => l.join('\n')), { minLength: 1, maxLength: 9 }), (texts) => {
    const s = told(texts, texts.map((_, i) => i))
    const now = texts.at(-1)!.split('\n')
    expect(s.lines.length).toBe(now.length)
    for (const l of s.lines) expect([l.born, ...l.changed]).toEqual([...new Set([l.born, ...l.changed])].sort((a, b) => a - b))
    let last = 0
    for (const g of s.gone()) {
      expect(g.before).toBeGreaterThanOrEqual(last)
      expect(g.before).toBeLessThanOrEqual(now.length)
      last = g.before
      expect(g.text.some((t) => /\w/.test(t))).toBe(true)
      expect([g.text[0]!.trim(), g.text.at(-1)!.trim()]).not.toContain('')
    }
    expect(s.pictures.length).toBe(texts.length)
    s.pictures.forEach((p, i) => {
      expect(p.written.length).toBe(texts[i]!.split('\n').length)
      expect(new Set(p.ids).size).toBe(p.ids.length)
    })
  }))
})
