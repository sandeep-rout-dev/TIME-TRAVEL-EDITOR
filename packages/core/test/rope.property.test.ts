import fc from 'fast-check'
import { expect, test } from 'vitest'
import { Rope } from '../src/index.ts'
import { checkInvariants, nodeSet } from './invariants.ts'

/** Positions are fractions, so every generated edit is valid for any document length. */
// Not fc.double: it samples bit patterns, so nearly every value would be almost 0.
const frac = fc.integer({ min: 0, max: 10_000 }).map((n) => n / 10_000)
const letter = fc.constantFrom('a', 'b', ' ', '\n', 'é', '😀')
const text = fc.string({ unit: letter, maxLength: 12 })
const longText = fc.string({ unit: letter, maxLength: 120, size: 'max' })
const edit = fc.oneof(
  fc.record({ op: fc.constant('insert' as const), a: frac, b: frac, text }),
  fc.record({ op: fc.constant('delete' as const), a: frac, b: frac, text }),
  fc.record({ op: fc.constant('replace' as const), a: frac, b: frac, text }),
  fc.record({ op: fc.constant('splitJoin' as const), a: frac, b: frac, text }),
)
const scenario = fc.record({
  start: longText,
  maxLeaf: fc.constantFrom(2, 3, 4, 8, 16, 512),
  edits: fc.array(edit, { maxLength: 60, size: 'max' }),
})
const runs = { numRuns: 500 }

/** Replays edits on the rope and on a plain string + per-character origin array. */
function replay(s: { start: string; maxLeaf: number; edits: { op: string; a: number; b: number; text: string }[] }) {
  let rope = Rope.from(s.start, { maxLeaf: s.maxLeaf, stamp: 0 })
  let model = s.start
  let origins: number[] = new Array(model.length).fill(0)
  const history = [{ rope, model, origins }]
  s.edits.forEach((e, i) => {
    const stamp = i + 1
    const [from, to] = [e.a, e.b].map((f) => Math.floor(f * model.length)).sort((x, y) => x - y) as [number, number]
    const end = e.op === 'insert' ? from : to
    const ins = e.op === 'delete' ? '' : e.text
    if (e.op === 'splitJoin') {
      const [l, r] = rope.split(from, stamp)
      expect([l.toString(), r.toString()]).toEqual([model.slice(0, from), model.slice(from)])
      checkInvariants(l.concat(r, stamp))
      rope = l.concat(r, stamp)
    } else {
      rope = e.op === 'insert' ? rope.insert(from, ins, stamp)
        : e.op === 'delete' ? rope.delete(from, end, stamp)
        : rope.replace(from, end, ins, stamp)
      model = model.slice(0, from) + ins + model.slice(end)
      origins = [...origins.slice(0, from), ...new Array<number>(ins.length).fill(stamp), ...origins.slice(end)]
    }
    history.push({ rope, model, origins })
  })
  return history
}

test('always matches a plain string, and the tree stays valid', () => {
  fc.assert(fc.property(scenario, (s) => {
    for (const { rope, model } of replay(s)) {
      expect(rope.toString()).toBe(model)
      expect(rope.length).toBe(model.length)
      checkInvariants(rope)
    }
  }), runs)
})

test('old versions never change, however much is edited later', () => {
  fc.assert(fc.property(scenario, frac, (s, f) => {
    const history = replay(s)
    // Branch from a random past version too, then re-check everything.
    const past = history[Math.floor(f * (history.length - 1))]!
    past.rope.insert(0, 'branch', 999).delete(0, 3, 1000)
    for (const { rope, model } of history) expect(rope.toString()).toBe(model)
  }), runs)
})

test('every character keeps its origin', () => {
  fc.assert(fc.property(scenario, (s) => {
    const { rope, origins } = replay(s).at(-1)!
    expect(origins.map((_o, i) => rope.originAt(i))).toEqual(origins)
  }), runs)
})

test('line index agrees with the string for every offset', () => {
  fc.assert(fc.property(scenario, (s) => {
    const { rope, model } = replay(s).at(-1)!
    expect(rope.lineCount).toBe(model.split('\n').length)
    for (let o = 0; o <= model.length; o++) {
      const before = model.slice(0, o).split('\n')
      const pos = { line: before.length - 1, column: before.at(-1)!.length }
      expect(rope.positionAt(o)).toEqual(pos)
      expect(rope.offsetAt(pos.line, pos.column)).toBe(o)
    }
  }), { numRuns: 200 })
})

test('slice and charAt agree with the string', () => {
  fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
    const { rope, model } = replay(s).at(-1)!
    const [a, b] = [x, y].map((f) => Math.floor(f * model.length)).sort((p, q) => p - q) as [number, number]
    expect(rope.slice(a, b)).toBe(model.slice(a, b))
    if (a < model.length) expect(rope.charAt(a)).toBe(model[a])
  }), runs)
})

test('birth stamps identify shared nodes: B\'s nodes born by version A are exactly those also in A', () => {
  fc.assert(fc.property(scenario, frac, (s, f) => {
    const history = replay(s)
    const a = Math.floor(f * (history.length - 1))
    const inA = nodeSet(history[a]!.rope.root)
    for (const n of nodeSet(history.at(-1)!.rope.root)) expect(n.birth <= a).toBe(inA.has(n))
  }), runs)
})

test('height stays within the AVL bound after adversarial front-insertion', () => {
  let r = Rope.from('', { maxLeaf: 2 })
  for (let i = 0; i < 5000; i++) r = r.insert(0, 'xyz', i)
  checkInvariants(r)
  const leafCount = [...r.chunks()].length
  expect(r.height).toBeLessThanOrEqual(1.4405 * Math.log2(leafCount + 2))
})
