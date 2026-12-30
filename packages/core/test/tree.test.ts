import fc from 'fast-check'
import { expect, test } from 'vitest'
import { FileTree } from '../src/tree.ts'

const op = fc.record({ file: fc.integer({ min: 0, max: 700 }), version: fc.option(fc.nat(9)) })
const state = (file: number, version: number) => ({ path: `f${file}`, version })

function build(ops: { file: number; version: number | null }[], from = FileTree.empty, model = new Map<number, unknown>()) {
  let tree = from
  for (const { file, version } of ops) {
    tree = tree.set(file, version === null ? null : state(file, version))
    if (version === null) model.delete(file)
    else model.set(file, state(file, version))
  }
  return { tree, model }
}

test('a tree holds what a plain map would, in file order, and older trees stay as they were', () => {
  fc.assert(fc.property(fc.array(op, { maxLength: 60 }), fc.array(op, { maxLength: 60 }), (first, second) => {
    const a = build(first)
    const before = [...a.tree.entries()]
    const b = build(second, a.tree, new Map(a.model))
    expect([...b.tree.entries()]).toEqual([...b.model].sort((x, y) => (x[0] as number) - (y[0] as number)))
    expect(b.tree.size).toBe(b.model.size)
    for (const { file } of second) expect(b.tree.get(file)).toEqual(b.model.get(file))
    expect([...a.tree.entries()]).toEqual(before)
  }))
})

test('changed files are found in either direction, whatever the sizes of the trees', () => {
  fc.assert(fc.property(fc.array(op, { maxLength: 40 }), fc.array(op, { maxLength: 40 }), (first, second) => {
    const a = build(first)
    const b = build(second, a.tree, new Map(a.model))
    const want = [...new Set([...a.model.keys(), ...b.model.keys()])]
      .filter((f) => JSON.stringify(a.model.get(f)) !== JSON.stringify(b.model.get(f))).sort((x, y) => x - y)
    expect(a.tree.changed(b.tree)).toEqual(want)
    expect(b.tree.changed(a.tree)).toEqual(want)
  }))
})

test('one change in a large tree shares the rest', () => {
  const a = build(Array.from({ length: 4000 }, (_, file) => ({ file, version: 0 }))).tree
  const b = a.set(1234, state(1234, 1))
  expect(b.sharedWith(a)).toEqual({ shared: a.nodeCount() - 3, own: 3 })
})
