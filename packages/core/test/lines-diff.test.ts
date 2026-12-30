import fc from 'fast-check'
import { expect, test } from 'vitest'
import { History, lineDiff } from '../src/index.ts'

const after = (a: string, b: string) => {
  const h = new History(a, { now: () => 0, maxLeaf: 8 })
  h.replace(0, a.length, b)
  return lineDiff(h, 0, h.head.id)
}

test('whole lines that were added, removed or changed', () => {
  const h = new History('one\ntwo\nthree\n', { now: () => 0 })
  h.insert(4, 'new\n')
  expect(lineDiff(h, 0, 1)).toEqual([{ aFrom: 1, aTo: 1, bFrom: 1, bTo: 2 }])
  expect(lineDiff(h, 1, 0)).toEqual([{ aFrom: 1, aTo: 2, bFrom: 1, bTo: 1 }])
  h.checkout(0); h.replace(5, 6, 'W')
  expect(lineDiff(h, 0, 2)).toEqual([{ aFrom: 1, aTo: 2, bFrom: 1, bTo: 2 }])
  expect(lineDiff(h, 0, 0)).toEqual([])
})

test('a line added at the very end counts as one', () => {
  const h = new History('a', { now: () => 0 })
  h.insert(1, '\nb')
  expect(lineDiff(h, 0, 1)).toEqual([{ aFrom: 1, aTo: 1, bFrom: 1, bTo: 2 }])
})

test('applying the lines of b to a gives b, whatever changed', () => {
  const text = fc.array(fc.constantFrom('a', 'b', 'cc', '', '  }'), { maxLength: 14 }).map((l) => l.join('\n'))
  fc.assert(fc.property(text, text, (a, b) => {
    const [al, bl] = [a.split('\n'), b.split('\n')]
    let at = 0
    const out: string[] = []
    for (const h of after(a, b)) {
      expect(al.slice(h.aFrom, h.aTo)).not.toEqual(bl.slice(h.bFrom, h.bTo))
      out.push(...al.slice(at, h.aFrom), ...bl.slice(h.bFrom, h.bTo))
      at = h.aTo
    }
    expect([...out, ...al.slice(at)]).toEqual(bl)
  }), { numRuns: 500 })
})
