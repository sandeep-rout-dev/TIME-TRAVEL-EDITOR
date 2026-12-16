// One thing the user did is one version, however the browser reports it.
import { describe, expect, test } from 'vitest'
import { History } from '../src/index.ts'

const clock = (start = '') => {
  let t = 0
  const h = new History(start, { now: () => (t += 50) })
  return { h, wait: (ms: number) => { t += ms } }
}
/** Feeds successive states of one composed word, each replacing the last, as browsers report it. */
function compose(h: History, at: number, states: string[], composition: number) {
  let last = ''
  for (const s of states) {
    h.apply([{ from: at, to: at + last.length, text: s }], { composition })
    last = s
  }
}

describe('several changes in one edit', () => {
  test('replacing three matches is one version and one undo', () => {
    const { h } = clock('aaa bbb ccc')
    h.apply([{ from: 0, to: 3, text: 'x' }, { from: 4, to: 7, text: 'y' }, { from: 8, to: 11, text: 'z' }])
    expect([h.size, h.text(), h.head.sealed]).toEqual([2, 'x y z', true])
    expect(h.head.summary).toEqual({ inserted: 3, deleted: 9, edits: 1, from: 0, preview: 'x' })
    expect(h.text(h.undo().id)).toBe('aaa bbb ccc')
  })

  test('touching changes and insertions at both ends are allowed', () => {
    const { h } = clock('abcd')
    h.apply([{ from: 0, to: 0, text: '<' }, { from: 0, to: 2, text: 'X' }, { from: 2, to: 4, text: '' }, { from: 4, to: 4, text: '>' }])
    expect(h.text()).toBe('<X>')
  })

  test('a single change behaves like insert, delete and replace', () => {
    const { h } = clock()
    for (const [i, c] of [...'hi'].entries()) h.apply([{ from: i, to: i, text: c }])
    expect([h.size, h.head.sealed]).toEqual([2, false])
    h.apply([{ from: 0, to: 2, text: '' }])
    expect([h.size, h.text()]).toEqual([3, ''])
  })

  test('changes that do nothing create no version', () => {
    const { h } = clock('abc')
    expect(h.apply([]).id).toBe(0)
    expect(h.apply([{ from: 1, to: 1, text: '' }]).id).toBe(0)
    expect(h.size).toBe(1)
  })

  test.each([
    ['overlapping', [{ from: 0, to: 2, text: 'x' }, { from: 1, to: 3, text: 'y' }]],
    ['out of order', [{ from: 2, to: 3, text: 'x' }, { from: 0, to: 1, text: 'y' }]],
    ['past the end', [{ from: 0, to: 1, text: 'x' }, { from: 2, to: 9, text: 'y' }]],
    ['backwards', [{ from: 2, to: 1, text: 'x' }]],
    ['fractional', [{ from: 0.5, to: 1, text: 'x' }]],
  ])('%s changes are refused and change nothing', (_name, changes) => {
    const { h } = clock('abc')
    h.insert(3, 'd')
    const before = h.head
    expect(() => h.apply(changes)).toThrow(RangeError)
    expect(h.head).toBe(before)
    expect(h.size).toBe(2)
  })
})

describe('composing with an input method', () => {
  const NAMASTE = ['n', 'na', 'नम', 'नमस', 'नमस्ते']

  test('one composed word is one version', () => {
    const { h, wait } = clock()
    compose(h, 0, NAMASTE.slice(0, 3), 1)
    wait(5000) // choosing a suggestion can take a while
    h.apply([{ from: 0, to: 2, text: NAMASTE[4]! }], { composition: 1 })
    expect([h.size, h.text()]).toEqual([2, 'नमस्ते'])
    expect(h.head.summary).toMatchObject({ inserted: 6, deleted: 0, from: 0, preview: 'नमस्ते' })
  })

  test('updates that touch only part of the word still count as the same word', () => {
    const { h } = clock('say ')
    h.apply([{ from: 4, to: 4, text: 'k' }], { composition: 1 })
    h.apply([{ from: 5, to: 5, text: 'aa' }], { composition: 1 })
    h.apply([{ from: 5, to: 7, text: 'i' }], { composition: 1 })
    expect([h.size, h.text(), h.head.summary.preview, h.head.summary.inserted]).toEqual([2, 'say ki', 'ki', 2])
  })

  test('composing right after typing joins that version; after a space it starts a new one', () => {
    const { h } = clock()
    h.insert(0, 'a')
    compose(h, 1, ['n', 'ना'], 1)
    expect([h.size, h.head.summary.preview, h.head.summary.inserted]).toEqual([2, 'aना', 3])
    h.insert(3, ' ')
    compose(h, 4, ['m', 'मे'], 2)
    expect([h.size, h.text(), h.head.summary.preview]).toEqual([3, 'aना मे', 'मे'])
  })

  test('typing continues the composed word\'s version', () => {
    const { h } = clock()
    compose(h, 0, NAMASTE, 1)
    h.insert(6, '!')
    expect([h.size, h.head.summary.preview]).toEqual([2, 'नमस्ते!'])
  })

  test('composing over a selection records what it replaced', () => {
    const { h } = clock('old text')
    h.apply([{ from: 0, to: 3, text: 'n' }], { composition: 1 })
    h.apply([{ from: 0, to: 1, text: 'नया' }], { composition: 1 })
    expect([h.size, h.text()]).toEqual([2, 'नया text'])
    expect(h.head.summary).toMatchObject({ inserted: 3, deleted: 3, preview: 'नया' })
  })

  test('a change outside the composed word is an ordinary edit', () => {
    const { h } = clock('abc ')
    compose(h, 4, ['n', 'न'], 1)
    h.apply([{ from: 0, to: 1, text: 'X' }], { composition: 1 })
    expect([h.size, h.text()]).toEqual([3, 'Xbc न'])
  })

  test('a change reaching past the composed word is an ordinary edit', () => {
    const { h } = clock('ab cd')
    h.apply([{ from: 3, to: 3, text: 'n' }], { composition: 1 })
    h.apply([{ from: 3, to: 6, text: 'X' }], { composition: 1 }) // the word is only 3..4
    expect([h.size, h.text(), h.text(1)]).toEqual([3, 'ab X', 'ab ncd'])
  })

  test('a word whose first update is already several characters stays open', () => {
    const { h } = clock()
    compose(h, 0, ['नाम', 'नामक'], 1)
    expect([h.size, h.head.sealed, h.text()]).toEqual([2, false, 'नामक'])
  })

  test('a version left during composition never changes', () => {
    const { h } = clock()
    compose(h, 0, ['n', 'na'], 1)
    h.checkout(0)
    h.checkout(1)
    h.apply([{ from: 0, to: 2, text: 'न' }], { composition: 1 })
    expect([h.text(1), h.text(2)]).toEqual(['na', 'न'])
  })
})

describe('visible characters', () => {
  test('emoji typed one after another share a version; a pasted word does not', () => {
    const { h } = clock()
    for (const e of ['😀', '👩‍💻', '🇮🇳']) h.insert(h.head.rope.length, e)
    expect([h.size, h.head.sealed, h.head.summary.edits]).toEqual([2, false, 3])
    h.insert(h.head.rope.length, 'pasted')
    expect([h.size, h.head.sealed]).toEqual([3, true])
  })
})
