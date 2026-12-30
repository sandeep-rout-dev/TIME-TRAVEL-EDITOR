import fc from 'fast-check'
import { expect, test } from 'vitest'
import { applyChanges, History, lineChanges, lineDiff } from '../src/index.ts'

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

test('a changed line and a block added after the next lines stay two changes', () => {
  const [a, b] = ['f() {\n  old()\n}\n\nlast()', 'f() {\n  new()\n}\n\ng() {\n  more()\n}\n\nlast()']
  expect(after(a, b)).toEqual([{ aFrom: 1, aTo: 2, bFrom: 1, bTo: 2 }, { aFrom: 4, aTo: 4, bFrom: 4, bTo: 8 }])
  expect(after(b, a)).toEqual([{ aFrom: 1, aTo: 2, bFrom: 1, bTo: 2 }, { aFrom: 4, aTo: 8, bFrom: 4, bTo: 4 }])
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

test('the same as places in the text: whole lines, and applying them gives b', () => {
  const text = fc.array(fc.constantFrom('a', 'b', 'cc', '', '  }'), { maxLength: 12 }).map((l) => l.join('\n'))
  fc.assert(fc.property(text, text, (a, b) => {
    const h = new History(a, { now: () => 0, maxLeaf: 8 })
    h.replace(0, a.length, b)
    const changes = lineChanges(h, 0, h.head.id)
    expect(applyChanges(a, b, changes)).toBe(b)
    for (const c of changes) if (c.aFrom > 0 && c.aFrom < a.length && a[c.aFrom] !== '\n') expect(a[c.aFrom - 1]).toBe('\n')
  }), { numRuns: 500 })
})
