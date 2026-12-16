import { beforeEach, describe, expect, test } from 'vitest'
import { ancestorChanges } from '../src/diff.ts'
import { applyChanges, diff, History, planMerge, readable, timeSearch } from '../src/index.ts'

let time = 0
const opts = { now: () => time, maxLeaf: 8 }
beforeEach(() => { time = 0 })
const write = (h: History, at: number, s: string) => { h.insert(at, s); h.seal() }

describe('diff', () => {
  test('shows a word change between parent and child', () => {
    const h = new History('the cat sat on the mat', opts)
    h.replace(4, 7, 'dog')
    const changes = diff(h, 0, 1)
    expect(changes).toEqual([{ aFrom: 4, aTo: 7, bFrom: 4, bTo: 7 }])
    expect(applyChanges(h.text(0), h.text(1), changes)).toBe(h.text(1))
  })
  test('character granularity is available', () => {
    const h = new History('the cat sat', opts)
    h.replace(6, 7, 'r')
    expect(diff(h, 0, 1, { granularity: 'char' })).toEqual([{ aFrom: 6, aTo: 7, bFrom: 6, bTo: 7 }])
  })
  test('works backwards and across branches', () => {
    const h = new History('one two three', opts)
    write(h, 0, 'A ')
    h.checkout(0)
    write(h, 13, ' B')
    expect(applyChanges(h.text(1), h.text(2), diff(h, 1, 2))).toBe('one two three B')
    expect(applyChanges(h.text(2), h.text(0), diff(h, 2, 0))).toBe('one two three')
    expect(diff(h, 2, 2)).toEqual([])
  })
  test('an edit both branches made identically is not reported', () => {
    const h = new History('the cat sat', opts)
    h.replace(4, 7, 'dog'); h.seal() // v1
    h.checkout(0)
    h.replace(4, 7, 'dog'); h.seal() // v2
    h.replace(8, 11, 'ran'); h.seal() // v3
    expect(diff(h, 1, 3)).toEqual([{ aFrom: 8, aTo: 11, bFrom: 8, bTo: 11 }])
  })
  test('words with combining vowel signs (Hindi) are not split', () => {
    const h = new History('मुझे हिंदी पसंद है', opts)
    h.replace(5, 10, 'किताब'); h.seal()
    expect(diff(h, 0, 1)).toEqual([{ aFrom: 5, aTo: 10, bFrom: 5, bTo: 10 }])
  })
  test('comparing versions that are not ancestor and descendant stops with an error', () => {
    const h = new History('aaaa bbbb cccc dddd', { now: () => 0, maxLeaf: 4 })
    h.replace(1, 2, 'x'); h.seal() // v1
    h.checkout(0)
    h.insert(19, 'y'); h.seal() // v2, on another branch
    expect(() => ancestorChanges(h, 1, 2)).toThrow(/not an ancestor/)
  })
  test('punctuation is kept as its own token', () => {
    const h = new History('Hello, world. Bye!', opts)
    h.replace(7, 12, 'there'); h.seal()
    const changes = diff(h, 0, 1)
    expect(changes).toEqual([{ aFrom: 7, aTo: 12, bFrom: 7, bTo: 12 }])
    expect(applyChanges(h.text(0), h.text(1), changes)).toBe('Hello, there. Bye!')
  })
  test('a region too different for Myers is still reported whole', () => {
    const h = new History('aaaa bbbb cccc', opts)
    h.replace(0, 14, 'xxxx yyyy zzzz'); h.seal()
    const changes = diff(h, 0, 1, { maxD: 1 })
    expect(applyChanges(h.text(0), h.text(1), changes)).toBe('xxxx yyyy zzzz')
  })
  test('skips shared subtrees: one edit in 1 MB visits only a few nodes', () => {
    const h = new History('lorem ipsum '.repeat(90_000), { now: () => 0 })
    h.insert(500_000, 'X')
    const stats = { visited: 0 }
    diff(h, 0, 1, { stats })
    expect(stats.visited).toBeLessThan(150)
  })
})

describe('where an insertion goes when several places fit', () => {
  test('both branches place it after the full stop, so they conflict instead of crossing', () => {
    const h = new History('It was slow. We waited.', { now: () => 0 })
    h.replace(7, 11, 'late'); write(h, h.head.rope.length, ' Mara laughed.')
    const a = h.head.id
    h.checkout(0)
    h.replace(0, 2, 'All'); write(h, h.head.rope.length, ' The boats turned.')
    expect(planMerge(h, a, h.head.id).conflicts).toMatchObject([{ base: '', ours: ' Mara laughed.', theirs: ' The boats turned.' }])
  })
  test('it moves on through unchanged text, and stops where the text differs', () => {
    const h = new History('one two two three', opts)
    write(h, 4, 'two ')
    expect(diff(h, 0, 1)).toEqual([{ aFrom: 12, aTo: 12, bFrom: 12, bTo: 16 }])
    expect(diff(h, 1, 0)).toEqual([{ aFrom: 12, aTo: 16, bFrom: 12, bTo: 12 }])
  })
  test('a removal moves the same way', () => {
    const h = new History('one two two three', opts)
    h.delete(4, 8); h.seal()
    expect(diff(h, 0, 1)).toEqual([{ aFrom: 8, aTo: 12, bFrom: 8, bTo: 8 }])
  })
  test('a change it reaches becomes part of it', () => {
    const h = new History('ab', { now: () => 0 })
    h.apply([{ from: 0, to: 0, text: 'a' }, { from: 1, to: 2, text: 'X' }])
    expect(diff(h, 0, 1, { granularity: 'char' })).toEqual([{ aFrom: 1, aTo: 2, bFrom: 1, bTo: 3 }])
  })
  test('it never splits a word', () => {
    const h = new History('x about', opts)
    write(h, 2, 'a ')
    expect(diff(h, 0, 1)).toEqual([{ aFrom: 2, aTo: 2, bFrom: 2, bTo: 4 }])
  })
  test('text that both branches share is not reported, even with different text around it', () => {
    const h = new History('It was slow.', { now: () => 0 })
    write(h, 12, ' Mara laughed.') // v1
    h.checkout(0)
    h.replace(7, 11, 'late'); h.seal() // v2
    write(h, 12, ' The boats turned. Mara laughed. So I looked.') // v3
    const [a, b] = [h.text(1), h.text(3)]
    const kept = diff(h, 1, 3).map((c) => a.slice(c.aFrom, c.aTo))
    expect([applyChanges(a, b, diff(h, 1, 3)), kept]).toEqual([b, ['slow', '', '']])
  })
})

describe('changes made readable', () => {
  const pieces = (a: string, b: string) => {
    const h = new History(a, { now: () => 0 })
    h.apply([{ from: 0, to: a.length, text: b }])
    const r = readable(h, 0, diff(h, 0, 1))
    expect(applyChanges(a, b, r)).toBe(b)
    return r.map((c) => [a.slice(c.aFrom, c.aTo), b.slice(c.bFrom, c.bTo)])
  }
  test('a rewritten sentence is one change, not a change per word', () => {
    expect(pieces('Then Mara laughed, and went home.', 'The boats turned on their ropes.')).toEqual([['Then Mara laughed, and went home', 'The boats turned on their ropes']])
  })
  test('separate words stay separate', () => {
    expect(pieces('the cat sat on the mat', 'the dog sat on the rug')).toEqual([['cat', 'dog'], ['mat', 'rug']])
    expect(pieces('a cat in a hat', 'a dog in a box')).toEqual([['cat', 'dog'], ['hat', 'box']])
  })
  test('a sentence both versions have stays unmarked, however much changed around it', () => {
    const shared = ' Then Mara laughed at all of us.'
    expect(pieces(`It was slow and rather cold that evening.${shared} We went home in the dark, barefoot.`, `The boats turned on their old ropes.${shared} So I looked back at the harbour wall.`).some(([a]) => a!.includes('Mara'))).toBe(false)
  })
  test('text that was only added never looks replaced', () => {
    expect(pieces('one two', 'zero one half two')).toEqual([['', 'zero '], ['', 'half ']])
  })
})

describe('merge', () => {
  const branches = () => {
    const h = new History('alpha beta gamma delta', opts) // v0
    h.replace(0, 5, 'ALPHA'); h.seal() // v1 ours
    h.checkout(0)
    h.replace(17, 22, 'DELTA'); h.seal() // v2 theirs
    return h
  }
  test('edits to different words merge cleanly, with two parents', () => {
    const h = branches()
    expect(planMerge(h, 1, 2).conflicts).toEqual([])
    const m = h.merge(1, 2)
    expect([h.text(m.id), m.parents, h.head.id, m.sealed]).toEqual(['ALPHA beta gamma DELTA', [1, 2], 3, true])
    expect(h.children(2)).toContain(3)
  })
  test('merged text keeps the version that really wrote it', () => {
    const h = branches()
    const m = h.merge(1, 2)
    expect(h.blame(m.id).map((s) => [s.from, s.to, s.version])).toEqual([[0, 5, 1], [5, 17, 0], [17, 22, 2]])
  })
  test('both sides changing the same word is a conflict', () => {
    const h = new History('the cat sat', opts)
    h.replace(4, 7, 'dog'); h.seal()
    h.checkout(0)
    h.replace(4, 7, 'cow'); h.seal()
    const plan = planMerge(h, 1, 2)
    expect(plan.base).toBe(0)
    expect(plan.conflicts.map(({ base, ours, theirs }) => [base, ours, theirs])).toEqual([['cat', 'dog', 'cow']])
    expect(() => h.merge(1, 2)).toThrow(RangeError)
    expect(h.text(h.merge(1, 2, ['theirs']).id)).toBe('the cow sat')
    expect(h.text(h.merge(1, 2, ['both']).id)).toBe('the dogcow sat')
    expect(h.text(h.merge(1, 2, [{ text: 'pig' }]).id)).toBe('the pig sat')
    expect(h.text(h.merge(1, 2, ['ours']).id)).toBe('the dog sat')
  })
  test('the same change on both sides is not a conflict', () => {
    const h = new History('the cat sat', opts)
    h.replace(4, 7, 'dog'); h.seal()
    h.checkout(0)
    h.replace(4, 7, 'dog'); h.seal()
    expect(planMerge(h, 1, 2).conflicts).toEqual([])
  })
  describe('merging the same branch again', () => {
    test('is refused when the branch has nothing new', () => {
      const h = branches()
      const m = h.merge(1, 2)
      expect([h.contains(m.id, 2), h.contains(m.id, 1), h.contains(2, 1)]).toEqual([true, true, false])
      expect(() => h.merge(m.id, 2)).toThrow(RangeError)
      h.insert(0, 'x'); h.seal()
      expect(() => h.merge(h.head.id, 2)).toThrow(RangeError)
    })
    test('starts from the last merge, so earlier changes do not conflict again', () => {
      const h = branches()
      h.merge(1, 2) // v3: ALPHA beta gamma DELTA
      h.replace(17, 22, 'OMEGA'); h.seal() // v4: ours reworks the word that came from theirs
      h.checkout(2)
      h.replace(6, 10, 'BETA'); h.seal() // v5: theirs changes a different word
      expect([h.mergeBase(4, 5), planMerge(h, 4, 5).conflicts]).toEqual([2, []])
      expect(h.text(h.merge(4, 5).id)).toBe('ALPHA BETA gamma OMEGA')
    })
    test('keeps our deletion of text that an earlier merge brought in', () => {
      const h = branches()
      h.merge(1, 2)
      h.delete(16, 22); h.seal() // v4: ours deletes " DELTA"
      h.checkout(2)
      h.replace(6, 10, 'BETA'); h.seal() // v5
      expect(h.text(h.merge(4, 5).id)).toBe('ALPHA BETA gamma')
    })
  })
  test('merging something already contained is refused', () => {
    const h = branches()
    expect(() => h.merge(1, 0)).toThrow(RangeError)
    expect(() => h.merge(1, 1)).toThrow(RangeError)
  })
})

describe('time search', () => {
  test('finds when text appeared and disappeared', () => {
    const h = new History('a b', opts) // v0
    write(h, 3, ' needle') // v1
    write(h, 0, 'x ') // v2
    h.delete(5, 12); h.seal() // v3
    const r = timeSearch(h, 'needle')
    expect([...r.counts]).toEqual([0, 1, 1, 0])
    expect(r.events).toEqual([{ version: 1, kind: 'appeared', count: 1 }, { version: 3, kind: 'disappeared', count: 0 }])
  })
  test('counts matches that span an edit point', () => {
    const h = new History('nee dle', opts)
    h.delete(3, 4); h.seal()
    expect([...timeSearch(h, 'needle').counts]).toEqual([0, 1])
  })
  test('can ignore case; rejects an empty query', () => {
    const h = new History('Needle', opts)
    expect([...timeSearch(h, 'needle', { caseSensitive: false }).counts]).toEqual([1])
    expect([...timeSearch(h, 'NEEDLE', { caseSensitive: false }).counts]).toEqual([1])
    expect(() => timeSearch(h, '')).toThrow(RangeError)
  })
})

test('time search counts a match once when two edits sit close together', () => {
  // A merge brings in two separate changes; the match spans both.
  const h = new History('a b c d', { now: () => 0, maxLeaf: 2 }) // v0
  h.replace(0, 1, 'x'); h.seal() // v1 theirs
  h.replace(4, 5, 'y'); h.seal() // v2 theirs
  h.checkout(0)
  h.replace(6, 7, 'z'); h.seal() // v3 ours
  const m = h.merge(3, 2) // v4
  expect(h.text(m.id)).toBe('x b y z')
  expect(timeSearch(h, 'x b y').counts[m.id]).toBe(1)
})

describe('blame', () => {
  test('gives a span per writing version, with times', () => {
    time = 100
    const h = new History('hello ', opts)
    time = 200
    write(h, 6, 'world')
    expect(h.blame(1)).toEqual([{ from: 0, to: 6, version: 0, createdAt: 100 }, { from: 6, to: 11, version: 1, createdAt: 200 }])
    expect(h.blame(1, 4, 8)).toEqual([{ from: 4, to: 6, version: 0, createdAt: 100 }, { from: 6, to: 8, version: 1, createdAt: 200 }])
  })
})
