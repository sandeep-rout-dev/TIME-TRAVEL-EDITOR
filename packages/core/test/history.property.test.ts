import fc from 'fast-check'
import { expect, test } from 'vitest'
import { History } from '../src/index.ts'
import { nodeSet } from './invariants.ts'

const frac = fc.integer({ min: 0, max: 10_000 }).map((n) => n / 10_000)
const letter = fc.constantFrom('a', 'b', ' ', '\n')
const action = fc.oneof(
  { weight: 6, arbitrary: fc.record({ kind: fc.constant('type' as const), at: frac, text: fc.string({ unit: letter, minLength: 1, maxLength: 3 }) }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant('delete' as const), at: frac, len: fc.integer({ min: 1, max: 3 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('replace' as const), at: frac, len: fc.integer({ min: 1, max: 3 }), text: fc.string({ unit: letter, maxLength: 3 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('many' as const), cuts: fc.array(frac, { minLength: 2, maxLength: 6 }), texts: fc.array(fc.string({ unit: letter, maxLength: 2 }), { minLength: 3, maxLength: 3 }) }) },
  // Updates of one composed word: each replaces [from, to) of the word so far.
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('compose' as const), at: frac, updates: fc.array(fc.record({ a: frac, b: frac, text: fc.string({ unit: letter, maxLength: 3 }) }), { minLength: 1, maxLength: 4 }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('checkout' as const), at: frac }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'undo' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'redo' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'seal' as const }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 3000 }) }) },
)
const scenario = fc.record({
  start: fc.string({ unit: letter, maxLength: 30 }),
  actions: fc.array(action, { maxLength: 80, size: 'max' }),
})

type Act = typeof action extends fc.Arbitrary<infer T> ? T : never

/** Runs a scenario while checking it against a model: the head text, plus a frozen copy of every sealed version. */
function run(s: { start: string; actions: Act[] }) {
  let time = 0
  const h = new History(s.start, { now: () => time, maxLeaf: 4 })
  let text = s.start
  let compositions = 0
  const frozen = new Map<number, string>()
  const parents: (number | null)[] = [null]
  for (const a of s.actions) {
    const at = 'at' in a ? Math.floor(a.at * (text.length + 1)) : 0
    if (a.kind === 'type') {
      const p = Math.min(at, text.length)
      h.insert(p, a.text)
      text = text.slice(0, p) + a.text + text.slice(p)
    } else if (a.kind === 'delete' || a.kind === 'replace') {
      const from = Math.min(at, text.length)
      const to = Math.min(from + a.len, text.length)
      const ins = a.kind === 'replace' ? a.text : ''
      a.kind === 'replace' ? h.replace(from, to, ins) : h.delete(from, to)
      text = text.slice(0, from) + ins + text.slice(to)
    } else if (a.kind === 'many') {
      const cuts = a.cuts.map((c) => Math.floor(c * text.length)).sort((p, q) => p - q)
      const changes = []
      for (let i = 0; i + 1 < cuts.length; i += 2) changes.push({ from: cuts[i]!, to: cuts[i + 1]!, text: a.texts[i / 2]! })
      const real = changes.filter((c) => c.to > c.from || c.text).length
      const size = h.size
      h.apply(changes)
      if (real > 1) expect(h.size).toBe(size + 1)
      for (const c of changes.reverse()) text = text.slice(0, c.from) + c.text + text.slice(c.to)
    } else if (a.kind === 'compose') {
      const start = Math.min(at, text.length)
      let end = start
      const size = h.size
      compositions++
      for (const u of a.updates) {
        const [p, q] = [u.a, u.b].map((x) => start + Math.floor(x * (end - start + 0.9999))).sort((x, y) => x - y) as [number, number]
        h.apply([{ from: p, to: q, text: u.text }], { composition: compositions })
        text = text.slice(0, p) + u.text + text.slice(q)
        end += u.text.length - (q - p)
      }
      expect(h.size).toBeLessThanOrEqual(size + 1) // one word, at most one new version
    } else if (a.kind === 'checkout') {
      text = h.text(h.checkout(Math.floor(a.at * (h.size - 0.0001))).id)
    } else if (a.kind === 'undo') text = h.text(h.undo().id)
    else if (a.kind === 'redo') text = h.text(h.redo().id)
    else if (a.kind === 'seal') h.seal()
    else time += a.ms
    // A new version always hangs off an existing one.
    while (parents.length < h.size) parents.push(h.parent(parents.length))
    expect(h.text()).toBe(text)
    for (let id = 0; id < h.size; id++) {
      const v = h.version(id)
      if (!v.sealed) continue
      if (!frozen.has(id)) frozen.set(id, h.text(id))
      expect(h.text(id)).toBe(frozen.get(id)) // sealed versions never change
      expect(h.parent(id)).toBe(parents[id])
    }
  }
  return h
}

test('matches a plain-string model, and sealed versions never change', () => {
  fc.assert(fc.property(scenario, (s) => { run(s) }), { numRuns: 300 })
})

test('ancestor queries agree with walking parent pointers', () => {
  fc.assert(fc.property(scenario, frac, frac, (s, x, y) => {
    const h = run(s)
    const a = Math.floor(x * (h.size - 0.0001))
    const b = Math.floor(y * (h.size - 0.0001))
    const naivePath = (id: number) => {
      const out = [id]
      for (let p = h.parent(id); p !== null; p = h.parent(p)) out.unshift(p)
      return out
    }
    const pa = naivePath(a), pb = naivePath(b)
    let i = 0
    while (i < pa.length && i < pb.length && pa[i] === pb[i]) i++
    expect(h.path(a)).toEqual(pa)
    expect(h.lca(a, b)).toBe(pa[i - 1])
    expect(h.isAncestor(a, b)).toBe(pb.includes(a))
    expect(h.version(b).depth).toBe(pb.length - 1)
  }), { numRuns: 300 })
})

test('birth stamps: a node in B born no later than its ancestor A is exactly a node of A', () => {
  fc.assert(fc.property(scenario, frac, (s, x) => {
    const h = run(s)
    h.seal()
    const b = h.head.id
    const path = h.path(b)
    const a = path[Math.floor(x * (path.length - 0.0001))]!
    const inA = nodeSet(h.version(a).rope.root)
    for (const n of nodeSet(h.version(b).rope.root)) expect(n.birth <= a).toBe(inA.has(n))
  }), { numRuns: 300 })
})

test('every character\'s origin is a version on the path to it', () => {
  fc.assert(fc.property(scenario, (s) => {
    const h = run(s)
    const onPath = new Set(h.path(h.head.id))
    const r = h.head.rope
    for (let i = 0; i < r.length; i++) expect(onPath.has(r.originAt(i))).toBe(true)
  }), { numRuns: 300 })
})
