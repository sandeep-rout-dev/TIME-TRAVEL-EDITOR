import { beforeEach, describe, expect, test } from 'vitest'
import { History } from '../src/index.ts'

/** A fake clock so pauses are deterministic. */
let time = 0
const clock = { now: () => time }
const later = (ms: number) => { time += ms }
beforeEach(() => { time = 1_000_000 })

const typeText = (h: History, s: string) => { for (const ch of s) h.insert(h.head.rope.length, ch) }

describe('starting out', () => {
  test('version 0 holds the initial text and is sealed', () => {
    const h = new History('hello', clock)
    expect([h.size, h.head.id, h.text(), h.head.sealed, h.parent(0)]).toEqual([1, 0, 'hello', true, null])
  })
  test('edits that change nothing create no version', () => {
    const h = new History('abc', clock)
    h.insert(1, '')
    h.delete(2, 2)
    expect(h.size).toBe(1)
  })
})

describe('coalescing keystrokes into versions', () => {
  test('one word typed continuously is one version', () => {
    const h = new History('', clock)
    typeText(h, 'hello')
    expect([h.size, h.text(1), h.head.summary.edits, h.head.summary.inserted]).toEqual([2, 'hello', 5, 5])
  })
  test('a word and its trailing space stay together; the next word starts a new version', () => {
    const h = new History('', clock)
    typeText(h, 'hi there')
    expect([h.text(1), h.text(2)]).toEqual(['hi ', 'hi there'])
  })
  test('word boundaries can be switched off', () => {
    const h = new History('', { ...clock, coalesce: { breakOnWord: false } })
    typeText(h, 'hi there')
    expect(h.size).toBe(2)
  })
  test('a pause starts a new version', () => {
    const h = new History('', clock)
    typeText(h, 'ab')
    later(1500)
    typeText(h, 'cd')
    expect([h.size, h.text(1)]).toEqual([3, 'ab'])
  })
  test('the pause length is configurable', () => {
    const h = new History('', { ...clock, coalesce: { pauseMs: 5000 } })
    typeText(h, 'ab')
    later(1500)
    typeText(h, 'cd')
    expect(h.size).toBe(2)
  })
  test('grouping can be changed on an open history', () => {
    let t = 0
    const h = new History('', { now: () => t })
    h.insert(0, 'a')
    h.configure({ pauseMs: 5000 })
    t = 4000
    h.insert(1, 'b')
    expect(h.size).toBe(2)
    h.configure({ breakOnWord: false })
    t = 8000
    h.insert(2, ' ')
    h.insert(3, 'c')
    expect(h.size).toBe(2)
  })

  test('moving the caret starts a new version', () => {
    const h = new History('xxxx', clock)
    h.insert(4, 'a')
    h.insert(0, 'b')
    expect([h.size, h.text(1), h.text(2)]).toEqual([3, 'xxxxa', 'bxxxxa'])
  })
  test('backspaces group together, but not with typing', () => {
    const h = new History('', clock)
    typeText(h, 'abcd')
    h.delete(3, 4)
    h.delete(2, 3)
    expect([h.size, h.text(1), h.text(2), h.head.summary.deleted]).toEqual([3, 'abcd', 'ab', 2])
    expect(h.head.summary.preview).toBe('cd')
  })
  test('forward deletes at the same caret group together', () => {
    const h = new History('abcdef', clock)
    h.delete(1, 2)
    h.delete(1, 2)
    expect([h.size, h.text()]).toEqual([2, 'adef'])
  })
  test('a paste is a version of its own', () => {
    const h = new History('', clock)
    typeText(h, 'ab')
    h.insert(2, 'PASTED')
    typeText(h, 'c')
    expect([h.size, h.text(2), h.text(3)]).toEqual([4, 'abPASTED', 'abPASTEDc'])
  })
  test('typing over a selection continues the replacement version', () => {
    const h = new History('hello world', clock)
    h.replace(6, 11, 'W')
    h.insert(7, 'o')
    expect([h.size, h.text(1)]).toEqual([2, 'hello Wo'])
  })
  test('a version holds at most maxEdits keystrokes', () => {
    const h = new History('', { ...clock, coalesce: { maxEdits: 3, breakOnWord: false } })
    typeText(h, 'abcdefg')
    expect([h.size, h.text(1), h.text(2)]).toEqual([4, 'abc', 'abcdef'])
  })
  test('seal() closes the open version', () => {
    const h = new History('', clock)
    typeText(h, 'ab')
    h.seal()
    typeText(h, 'c')
    expect([h.size, h.version(1).sealed, h.head.sealed]).toEqual([3, true, false])
  })
  test('the summary records where and what', () => {
    const h = new History('0123456789', clock)
    h.replace(2, 5, 'ab')
    expect(h.head.summary).toEqual({ inserted: 2, deleted: 3, edits: 1, from: 2, preview: 'ab' })
  })
  test('a version records when it started and when it last changed', () => {
    const h = new History('', clock)
    h.insert(0, 'a')
    later(200)
    h.insert(1, 'b')
    expect([h.head.createdAt, h.head.updatedAt]).toEqual([1_000_000, 1_000_200])
  })
})

describe('branching', () => {
  test('editing an old version creates a branch and loses nothing', () => {
    const h = new History('', clock)
    typeText(h, 'one ')
    typeText(h, 'two')
    h.checkout(1)
    typeText(h, 'three')
    expect(h.text()).toBe('one three')
    expect(h.children(1)).toEqual([2, 3])
    expect([h.text(2), h.tips()]).toEqual(['one two', [2, 3]])
  })
  test('checking out seals the open version, so it cannot be changed later', () => {
    const h = new History('', clock)
    typeText(h, 'ab')
    h.checkout(0)
    h.checkout(1)
    typeText(h, 'c')
    expect([h.text(1), h.text(2), h.parent(2)]).toEqual(['ab', 'abc', 1])
  })
  test('each version\'s characters carry that version\'s id', () => {
    const h = new History('', clock)
    typeText(h, 'hi ')
    typeText(h, 'yo')
    expect([0, 1, 2, 3, 4].map((i) => h.head.rope.originAt(i))).toEqual([1, 1, 1, 2, 2])
  })
})

describe('navigation', () => {
  const build = () => {
    const h = new History('', clock)
    typeText(h, 'a ')
    typeText(h, 'b ')
    typeText(h, 'c')
    return h
  }
  test('undo and redo walk the tree', () => {
    const h = build()
    expect([h.undo().id, h.undo().id, h.redo().id, h.redo().id]).toEqual([2, 1, 2, 3])
  })
  test('undo at the root and redo at a tip stay put', () => {
    const h = build()
    expect(h.redo().id).toBe(3)
    h.checkout(0)
    expect(h.undo().id).toBe(0)
  })
  test('redo follows the branch you used most recently', () => {
    const h = build()
    h.checkout(1)
    typeText(h, 'x')
    h.checkout(2)
    h.checkout(1)
    expect(h.redo().id).toBe(2)
    h.checkout(4)
    h.checkout(1)
    expect(h.redo().id).toBe(4)
  })
  test('redo after undo returns down the branch you came up', () => {
    const h = build()
    h.checkout(1)
    typeText(h, 'x')
    h.checkout(3)
    h.undo()
    h.undo()
    expect(h.redo().id).toBe(2)
  })
  test('path, ancestors and depth', () => {
    const h = build()
    expect(h.path(3)).toEqual([0, 1, 2, 3])
    expect([h.version(3).depth, h.ancestorAt(3, 1), h.isAncestor(1, 3), h.isAncestor(3, 1)]).toEqual([3, 1, true, false])
  })
  test('lowest common ancestor of two branches', () => {
    const h = build()
    h.checkout(1)
    typeText(h, 'x')
    expect([h.lca(3, 4), h.lca(3, 2), h.lca(4, 4), h.lca(0, 4)]).toEqual([1, 2, 4, 0])
  })
  test('unknown versions throw RangeError', () => {
    const h = build()
    for (const act of [() => h.checkout(9), () => h.version(-1), () => h.text(1.5), () => h.ancestorAt(3, 4)]) {
      expect(act).toThrow(RangeError)
    }
  })
})

describe('bookmarks', () => {
  test('label versions and list them', () => {
    const h = new History('', clock)
    typeText(h, 'draft ')
    h.bookmark(1, 'First draft')
    typeText(h, 'two')
    expect(h.bookmarks().map((v) => [v.id, v.label])).toEqual([[1, 'First draft']])
    h.unbookmark(1)
    expect(h.bookmarks()).toEqual([])
  })
  test('bookmarking the open version seals it', () => {
    const h = new History('', clock)
    typeText(h, 'ab')
    h.bookmark(1, 'keep')
    typeText(h, 'c')
    expect([h.text(1), h.size]).toEqual(['ab', 3])
  })
  test('an empty label is rejected', () => {
    expect(() => new History('', clock).bookmark(0, '  ')).toThrow(RangeError)
  })
})
