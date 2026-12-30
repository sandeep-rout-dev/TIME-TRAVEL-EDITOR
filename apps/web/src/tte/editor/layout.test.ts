import { expect, test } from 'vitest'
import { close, type Layout, merge, open, parse, split, start, step } from './layout.ts'

const show = (l: Layout) => l.panes.map((p, i) => `${i === l.focused ? '*' : ''}${p.tabs.map((t) => (t === p.active ? `[${t}]` : t)).join(' ')}`)
const of = (...files: number[]) => files.reduce((l, f) => open(l, f), start)

test('files open as tabs, once each', () => {
  expect(show(of(1, 2, 3, 2))).toEqual(['*1 [2] 3'])
})
test('a new tab goes beside the active one', () => {
  expect(show(open(of(1, 2, 3, 1), 9))).toEqual(['*1 [9] 2 3'])
})
test('closing the active tab shows its neighbour', () => {
  expect(show(close(of(1, 2, 3, 2), 0, 2))).toEqual(['*1 [3]'])
  expect(show(close(of(1, 2, 3), 0, 3))).toEqual(['*1 [2]'])
  expect(show(close(of(1, 2, 3), 0, 1))).toEqual(['*2 [3]'])
  expect(show(close(of(1), 0, 1))).toEqual(['*'])
})
test('splitting shows the same file twice, and files then open where the focus is', () => {
  const l = split(of(1, 2))
  expect(show(l)).toEqual(['1 [2]', '*[2]'])
  expect(show(open(l, 5))).toEqual(['1 [2]', '*2 [5]'])
  expect(split(l)).toBe(l)
  expect(split(start)).toBe(start)
})
test('the second pane goes with its last tab, whichever pane that is', () => {
  const l = split(of(1, 2))
  expect(show(close(l, 1, 2))).toEqual(['*1 [2]'])
  expect(show(close(close(l, 0, 1), 0, 2))).toEqual(['*[2]'])
})
test('joining the panes keeps every tab', () => {
  expect(show(merge(open(split(of(1, 2)), 7)))).toEqual(['*1 2 [7]'])
})
test('stepping goes round', () => {
  expect(show(step(of(1, 2, 3), 1))).toEqual(['*[1] 2 3'])
  expect(show(step(of(1, 2, 3, 1), -1))).toEqual(['*1 2 [3]'])
  expect(step(start, 1)).toBe(start)
})
test('what was stored is checked: files that are gone, repeats and nonsense are dropped', () => {
  const l = open(split(of(1, 2)), 5)
  expect(parse(JSON.stringify(l), new Set([1, 2, 5]))).toEqual(l)
  expect(show(parse(JSON.stringify(l), new Set([1, 5]))!)).toEqual(['[1]', '*[5]'])
  expect(show(parse(JSON.stringify(l), new Set([1]))!)).toEqual(['*[1]'])
  for (const bad of [null, '', '[]', '{"panes":3}', '{"panes":[{"tabs":["x"]}]}']) expect(parse(bad, new Set([1]))).toBe(null)
})
