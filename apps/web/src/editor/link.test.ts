import { History, type TextChange } from '@rootline/core'
import { EditorSelection, EditorState } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import type { Transaction } from '@codemirror/state'
import { changesOf, jump, textBase } from './link.ts'

/** Records an edit made while version `shown` is on screen, as the workspace does. Returns the version then shown. */
function absorb(h: History, shown: number, tr: Transaction, composition?: number): number {
  const changes = changesOf(tr)
  if (changes.length === 0) return shown
  if (h.head.id !== shown) h.checkout(shown)
  return h.apply(changes, composition === undefined ? {} : { composition }).id
}

const frac = fc.integer({ min: 0, max: 9999 }).map((n) => n / 10_000)
const text = fc.string({ unit: fc.constantFrom('a', 'b', ' ', '\n', '\r', '😀', 'ि', 'न'), maxLength: 5 })
const action = fc.oneof(
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('edit' as const), cuts: fc.array(frac, { minLength: 2, maxLength: 6 }), texts: fc.array(text, { minLength: 3, maxLength: 3 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('compose' as const), at: frac, texts: fc.array(text, { minLength: 1, maxLength: 4 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('show' as const), to: frac, land: fc.boolean() }) },
)

const start = (doc: string) => EditorState.create({ doc, extensions: textBase })

describe('editor and engine', () => {
  test('always hold the same text, through edits, composing and jumps between any versions', () => {
    fc.assert(fc.property(text, fc.array(action, { maxLength: 30 }), (first, actions) => {
      let time = 0
      const h = new History(first, { now: () => (time += 300), maxLeaf: 4 })
      let state = start(first)
      let shown = 0
      let composition = 0
      const same = () => {
        expect(state.doc.toString()).toBe(h.text(shown))
        expect(state.doc.length).toBe(h.version(shown).rope.length)
      }
      const edit = (changes: TextChange[], token?: number) => {
        const tr = state.update({ changes: changes.map((c) => ({ from: c.from, to: c.to, insert: c.text })) })
        shown = absorb(h, shown, tr, token)
        state = tr.state
        same()
      }
      for (const a of actions) {
        const n = state.doc.length
        if (a.kind === 'edit') {
          const cuts = a.cuts.map((c) => Math.floor(c * (n + 1))).sort((x, y) => x - y)
          edit(a.texts.slice(0, cuts.length >> 1).map((t, i) => ({ from: cuts[2 * i]!, to: cuts[2 * i + 1]!, text: t })))
        } else if (a.kind === 'compose') {
          const at = Math.floor(a.at * (n + 1))
          let length = 0
          composition++
          for (const t of a.texts) {
            edit([{ from: at, to: at + length, text: t }], composition)
            length = t.length
          }
        } else {
          const to = Math.floor(a.to * h.size)
          state = state.update(jump(h, shown, to)).state
          shown = to
          if (a.land) h.checkout(to)
          same()
        }
      }
    }), { numRuns: 300 })
  })

  test('editing a version that is only shown starts a branch from it', () => {
    const h = new History('one')
    h.insert(3, ' two')
    const tr = start('one').update({ changes: { from: 0, insert: 'x' } })
    expect(absorb(h, 0, tr)).toBe(2)
    expect([h.parent(2), h.text(2), h.text(1)]).toEqual([0, 'xone', 'one two'])
  })

  test('a jump puts the caret after the last change', () => {
    const h = new History('the tide came in slowly')
    h.replace(17, 23, 'fast')
    const { state } = start(h.text(0)).update(jump(h, 0, 1))
    expect(state.selection.main).toEqual(EditorSelection.cursor(21))
    expect(start(h.text(1)).update(jump(h, 1, 0)).state.selection.main.head).toBe(23)
  })

  test('a jump sends only what changed', () => {
    const h = new History('word '.repeat(50_000))
    h.insert(100, 'new ')
    const spec = jump(h, 0, 1)
    expect(JSON.stringify(spec.changes).length).toBeLessThan(100)
  })
})
