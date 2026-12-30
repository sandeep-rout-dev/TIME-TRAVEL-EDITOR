import { Project } from '@rootline/core'
import { expect, test } from 'vitest'
import { fileRows, middle } from './rows.ts'

const make = (a: string, b: string) => {
  const p = new Project([['a.js', a]], { now: () => 0 })
  p.edit(0, [{ from: 0, to: a.length, text: b }])
  return fileRows(p, 0, 0, 1)
}

test('changed lines with three lines around them; the rest is folded', () => {
  const a = Array.from({ length: 20 }, (_, i) => `line ${i}`)
  const b = a.with(10, 'other').toSpliced(12, 0, 'new')
  const rows = make(a.join('\n'), b.join('\n'))
  expect(rows.map((r) => (r.kind === 'fold' ? `fold ${r.lines}` : `${r.a ?? ''}|${r.b ?? ''}`))).toEqual([
    'fold 7', '8|8', '9|9', '10|10', '11|11', '12|12', '|13', '13|14', '14|15', '15|16', 'fold 5',
  ])
  expect(rows[4]).toMatchObject({ kind: 'line', left: 'line 10', right: 'other', change: 0 })
  expect(rows[6]).toMatchObject({ kind: 'line', left: null, right: 'new', change: 1 })
})

test('a file that is only on one side is shown in full', () => {
  const p = new Project([], { now: () => 0 })
  p.create('n.js', 'x\ny')
  expect(fileRows(p, 0, 0, 1)).toMatchObject([{ left: null, right: 'x' }, { left: null, right: 'y' }])
  expect(fileRows(p, 0, 1, 0)).toMatchObject([{ left: 'x', right: null }, { left: 'y', right: null }])
})

test('equal files have no rows, and short gaps are not folded', () => {
  expect(make('a\nb', 'a\nb')).toEqual([])
  expect(make('1\n2\n3\n4\n5\n6\n7\n8', 'x\n2\n3\n4\n5\n6\n7\ny').some((r) => r.kind === 'fold')).toBe(false)
})

test('the part of a line that differs', () => {
  expect(middle('let a = 1', 'let a = 25')).toEqual([[8, 9], [8, 10]])
  expect(middle('aa', 'aaa')).toEqual([[2, 2], [2, 3]])
  expect(middle('x', 'completely')).toEqual([[0, 1], [0, 10]])
})
