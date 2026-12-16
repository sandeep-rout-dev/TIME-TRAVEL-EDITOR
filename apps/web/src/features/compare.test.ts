import { History } from '@rootline/core'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { play, scenario } from '../../../../packages/core/test/scenario.ts'
import { type Block, compareBlocks, openFold, type Part, startingEnds } from './compare.ts'

const pair = (a: string, b: string) => {
  const h = new History(a, { now: () => 0 })
  h.apply([{ from: 0, to: a.length, text: b }])
  return h
}
const rows = (blocks: Block[]): (number | (string | null)[])[] => blocks.map((b) => (b.kind === 'row' ? b.cells.map((c) => c && c.map((p) => (p.kind === 'gap' ? '…' : p.kind === 'same' ? p.text : `${p.kind === 'del' ? '-' : '+'}[${p.text}]`)).join('')) : b.paragraphs))
const side = (h: History) => compareBlocks(h, 0, 1, 'word', 'side')

describe('side by side', () => {
  test('equal versions show nothing', () => {
    expect(compareBlocks(new History('a\nb'), 0, 0, 'word', 'side')).toEqual({ changes: 0, blocks: [] })
  })
  test('one changed word brings one paragraph around it and folds the rest', () => {
    const before = ['one', 'two', 'three', 'four', 'the cat sat', 'six', 'seven', 'eight', 'nine'].join('\n\n')
    const { changes, blocks } = side(pair(before, before.replace('cat', 'dog')))
    expect(changes).toBe(1)
    expect(rows(blocks)).toEqual([
      3,
      ['four\n', 'four\n'], ['\n', '\n'],
      ['the -[cat] sat\n', 'the +[dog] sat\n'],
      ['\n', '\n'], ['six\n', 'six\n'],
      3,
    ])
  })
  test('a fold of a single paragraph is shown instead', () => {
    expect(rows(side(pair('a\nb\nc', 'a\nb\nX')).blocks)).toEqual([['a\n', 'a\n'], ['b\n', 'b\n'], ['-[c]', '+[X]']])
  })
  test('added and removed paragraphs stand alone', () => {
    expect(rows(side(pair('a\nb', 'a\nnew here\nb')).blocks)).toContainEqual([null, '+[new here\n]'])
    expect(rows(side(pair('a\nold one\nb', 'a\nb')).blocks)).toContainEqual(['-[old one\n]', null])
    expect(rows(side(pair('x', 'x\n\nWe went home.')).blocks)).toEqual([['x', 'x+[\n]'], [null, '+[\n]'], [null, '+[We went home.]']])
  })
  test('a paragraph added before a changed one does not push it out of line', () => {
    expect(rows(side(pair('the cat sat down', 'brand new\nthe dog sat down')).blocks)).toEqual([[null, '+[brand new\n]'], ['the -[cat] sat down', 'the +[dog] sat down']])
  })
  test('splitting a paragraph shows the line break', () => {
    expect(rows(side(pair('one two', 'one\ntwo')).blocks)).toEqual([['one-[ ]two', 'one+[\n]'], [null, 'two']])
  })
  test('a very long paragraph is shortened around its change', () => {
    const words = 'lorem '.repeat(16_667)
    const { blocks } = side(pair(`${words}cat ${words}`, `${words}dog ${words}`))
    const [cell] = (blocks[0] as Extract<Block, { kind: 'row' }>).cells as [Part[]]
    expect(cell.filter((p) => p.kind === 'gap')).toHaveLength(2)
    expect(cell.reduce((n, p) => n + (p.kind === 'gap' ? 0 : p.text.length), 0)).toBeLessThan(1000)
  })
  test('shortening never cuts an emoji in half', () => {
    const face = '😀'.repeat(2000)
    for (const pad of ['', 'x']) {
      const { blocks } = side(pair(`${pad}${face} cat`, `${pad}${face} dog`))
      const texts = blocks.flatMap((b) => (b.kind === 'row' ? b.cells.flatMap((c) => c!.map((p) => (p.kind === 'gap' ? '' : p.text))) : []))
      for (const t of texts) expect(t.isWellFormed()).toBe(true)
    }
  })
})

test('inline puts removed and added text in one column', () => {
  const r = compareBlocks(pair('the cat sat\nend', 'the dog sat\nnew\nend'), 0, 1, 'word', 'inline')
  expect(rows(r.blocks)).toEqual([['the -[cat]+[dog] sat\n'], ['+[new\n]'], ['end']])
})

test('a very long fold opens a part at a time', () => {
  const h = pair(`${'line\n'.repeat(20_000)}cat`, `${'line\n'.repeat(20_000)}dog`)
  const fold = side(h).blocks[0] as Extract<Block, { kind: 'fold' }>
  expect(fold.paragraphs).toBe(19_999)
  const opened = openFold(h.text(1), fold, 2)
  expect(opened.map((b) => b.kind)).toEqual(['row', 'fold'])
  expect((opened[1] as typeof fold).paragraphs).toBeLessThan(19_999)
})

test('with everything opened, each side spells its version', () => {
  const frac = fc.double({ min: 0, max: 0.9999, noNaN: true })
  fc.assert(fc.property(scenario.map((x) => play(x)), frac, frac, fc.constantFrom('word' as const, 'char' as const), (h, x, y, by) => {
    const [a, b] = [Math.floor(x * h.size), Math.floor(y * h.size)]
    const [ta, tb] = [h.text(a), h.text(b)]
    if (ta === tb) {
      expect(compareBlocks(h, a, b, by, 'side')).toEqual({ changes: 0, blocks: [] })
      return
    }
    const spell = (view: 'side' | 'inline', pick: (b: Extract<Block, { kind: 'row' }>) => Part[] | null | undefined, skip: string) =>
      compareBlocks(h, a, b, by, view).blocks.map((blk) => (blk.kind === 'fold' ? tb.slice(blk.from, blk.to)
        : (pick(blk) ?? []).filter((p) => p.kind !== skip).map((p) => (p.kind === 'gap' ? tb.slice(p.from, p.to) : p.text)).join(''))).join('')
    expect(spell('side', (r) => r.cells[0], 'add')).toBe(ta)
    expect(spell('side', (r) => r.cells[1], 'del')).toBe(tb)
    expect(spell('inline', (r) => r.cells[0], 'add')).toBe(ta)
    expect(spell('inline', (r) => r.cells[0], 'del')).toBe(tb)
    const { changes, blocks } = compareBlocks(h, a, b, by, 'side')
    const seen = new Set(blocks.flatMap((blk) => (blk.kind === 'row' ? blk.cells.flatMap((c) => (c ?? []).flatMap((p) => ('change' in p ? [p.change] : []))) : [])))
    expect([...seen].sort((p, q) => p - q)).toEqual(Array.from({ length: changes }, (_, i) => i))
  }), { numRuns: 400 })
})

describe('what compare starts with', () => {
  const h = new History('a', { now: () => 0 })
  for (const t of ['b', 'c', 'd']) { h.insert(0, `${t} `); h.seal() }
  test('an old version is compared with the latest', () => {
    expect(startingEnds(h, 1)).toEqual({ a: 1, b: 3, active: 'b' })
  })
  test('the latest is compared with the one before, or with the nearest bookmark', () => {
    expect(startingEnds(h, 3)).toEqual({ a: 2, b: 3, active: 'a' })
    h.bookmark(0, 'x'); h.bookmark(1, 'y')
    expect(startingEnds(h, 3)).toEqual({ a: 1, b: 3, active: 'a' })
  })
  test('a document with one version is compared with itself', () => {
    expect(startingEnds(new History('a'), 0)).toEqual({ a: 0, b: 0, active: 'a' })
  })
})
