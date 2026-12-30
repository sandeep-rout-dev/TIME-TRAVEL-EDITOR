import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { groupSteps, loadProject, Project, ProjectWriter } from '../src/index.ts'

let time = 0
const make = (files: [string, string][] = [['a.js', 'one\ntwo\nthree\nfour\nfive\n'], ['b.js', 'b\n']]) => {
  time = 0
  return new Project(files, { now: () => time })
}
const state = (p: Project, id = p.head.id) => Object.fromEntries(p.files(id).map((f) => [f.path, p.text(f.file, id)]))
const put = (p: Project, file: number, from: string, to: string) => {
  const at = p.text(file).indexOf(from)
  p.edit(file, [{ from: at, to: at + from.length, text: to }])
  p.seal()
}
/** Does `mine` on the main line and `other` on a branch, and goes back to the main line. Returns the branch's tip. */
function apart(p: Project, mine: () => void, other: () => void): number {
  const base = p.head.id
  mine()
  const tip = p.head.id
  p.checkout(base)
  other()
  const theirs = p.head.id
  p.checkout(tip)
  return theirs
}

describe('merging branches of a project', () => {
  test('changes in different files and different lines come together', () => {
    const p = make()
    const theirs = apart(p, () => { put(p, 0, 'one', 'ONE'); p.create('mine.js', 'm') }, () => { put(p, 0, 'five', 'FIVE'); put(p, 1, 'b', 'B'); p.create('theirs.js', 't') })
    const plan = p.planMerge(theirs)
    expect(plan.open).toBe(0)
    p.merge(plan)
    expect(state(p)).toEqual({ 'a.js': 'ONE\ntwo\nthree\nfour\nFIVE\n', 'b.js': 'B\n', 'mine.js': 'm', 'theirs.js': 't' })
    expect(p.head).toMatchObject({ kind: 'merge', parents: [plan.ours, theirs] })
    expect(p.contains(p.head.id, theirs)).toBe(true)
    expect(() => p.planMerge(theirs)).toThrow('already')
  })

  test('the same lines changed differently are a conflict, settled one by one', () => {
    const p = make()
    const theirs = apart(p, () => { put(p, 0, 'two', 'mine') }, () => { put(p, 0, 'two', 'theirs') })
    const plan = p.planMerge(theirs)
    expect(plan.open).toBe(1)
    expect(plan.files).toMatchObject([{ file: 0, text: { conflicts: [{ base: 'two\n', ours: 'mine\n', theirs: 'theirs\n' }] } }])
    expect(() => p.merge(plan)).toThrow('1 choice')
    p.merge(plan, new Map([[0, { text: [{ text: 'both of us\n' }] }]]))
    expect(p.text(0)).toBe('one\nboth of us\nthree\nfour\nfive\n')
  })

  test('a line changed in two ways is one question about the whole line', () => {
    const p = make([['a.js', 'x\n  items.sort((a, b) => b.n - a.n)\ny\n']])
    const theirs = apart(p, () => { put(p, 0, 'b.n - a.n', 'a.n - b.n') }, () => { put(p, 0, 'items.sort((a, b) => b.n - a.n)', 'heap.up(b.n)') })
    const plan = p.planMerge(theirs)
    expect(plan.files[0]!.text!.conflicts).toMatchObject([{ ours: '  items.sort((a, b) => a.n - b.n)\n', theirs: '  heap.up(b.n)\n' }])
  })

  test.each([['ours', undefined], ['theirs', 'one\nTWO\nthree\nfour\nfive\n']] as const)('deleted here, changed there: %s', (keep, text) => {
    const p = make()
    const theirs = apart(p, () => { p.remove([0]) }, () => { put(p, 0, 'two', 'TWO') })
    const plan = p.planMerge(theirs)
    expect(plan.files).toMatchObject([{ file: 0, presence: { ours: false, theirs: true } }])
    p.merge(plan, new Map([[0, { presence: keep }]]))
    expect(state(p)['a.js']).toBe(text)
  })

  test('deleted there and not touched here: deleted. Deleted on both sides: no question', () => {
    const p = make()
    const theirs = apart(p, () => { p.remove([1]) }, () => { p.remove([0, 1]) })
    p.merge(p.planMerge(theirs))
    expect(state(p)).toEqual({})
  })

  test('a file renamed here and edited there keeps both changes; two different names are a choice', () => {
    const p = make()
    const theirs = apart(p, () => { p.rename(0, 'lib/a.js') }, () => { put(p, 0, 'two', 'TWO') })
    p.merge(p.planMerge(theirs))
    expect(state(p)['lib/a.js']).toContain('TWO')
    const q = make()
    const other = apart(q, () => { q.rename(0, 'x.js') }, () => { q.rename(0, 'y.js') })
    const plan = q.planMerge(other)
    expect([plan.open, plan.files[0]!.name]).toEqual([1, { ours: 'x.js', theirs: 'y.js' }])
    q.merge(plan, new Map([[0, { name: 'theirs' }]]))
    expect(Object.keys(state(q))).toEqual(['b.js', 'y.js'])
  })

  test('two new files with one name are both kept, unless they are equal', () => {
    const p = make()
    const theirs = apart(p, () => { p.create('new.js', 'mine'); p.create('same.js', 's') }, () => { p.create('new.js', 'theirs'); p.create('same.js', 's') })
    p.nameLine(p.lineOf(theirs), 'idea')
    p.merge(p.planMerge(theirs))
    expect(state(p)).toMatchObject({ 'new.js': 'mine', 'new (idea).js': 'theirs', 'same.js': 's' })
    expect(Object.keys(state(p))).toHaveLength(5)
  })

  test('a restore on one side is not undone by the other', () => {
    const p = make()
    put(p, 0, 'two', 'WRONG')
    const theirs = apart(p, () => { p.restore(0, [0]) }, () => { put(p, 0, 'five', 'FIVE') })
    p.merge(p.planMerge(theirs))
    expect(p.text(0)).toBe('one\ntwo\nthree\nfour\nFIVE\n')
  })

  test('a second merge of the same branch only brings what is new', () => {
    const p = make()
    const theirs = apart(p, () => { put(p, 0, 'one', 'ONE') }, () => { put(p, 0, 'five', 'FIVE') })
    p.merge(p.planMerge(theirs))
    const merged = p.head.id
    p.checkout(theirs)
    put(p, 0, 'four', 'FOUR')
    const more = p.head.id
    p.checkout(merged)
    const plan = p.planMerge(more)
    expect([plan.base, plan.open]).toEqual([theirs, 0])
    p.merge(plan)
    expect(p.text(0)).toBe('ONE\ntwo\nthree\nFOUR\nFIVE\n')
  })

  test('a merged project is saved and opened again', () => {
    const p = make()
    const theirs = apart(p, () => { put(p, 0, 'two', 'mine') }, () => { put(p, 0, 'two', 'theirs'); p.create('n.js', 'n') })
    p.merge(p.planMerge(theirs), new Map([[0, { text: ['both'] }]]))
    const b = new ProjectWriter(p).collect()
    const { project: q, report } = loadProject({ files: b.files.map((f) => ({ id: f.file, maxLeaf: f.maxLeaf, ...f.batch })), entries: b.entries, head: b.head })
    expect(report).toMatchObject({ dropped: 0, files: [] })
    expect([state(q), q.head.parents]).toEqual([state(p), p.head.parents])
  })

  test('random branches: a merge takes every file from the only side that changed it', () => {
    const act = fc.record({ file: fc.nat(3), what: fc.constantFrom('edit', 'rename', 'remove'), n: fc.nat(99) })
    fc.assert(fc.property(fc.array(act, { maxLength: 6 }), fc.array(act, { maxLength: 6 }), (mine, others) => {
      const p = make([['0.js', '0'], ['1.js', '1'], ['2.js', '2'], ['3.js', '3']])
      const run = (list: typeof mine, own: number) => () => {
        for (const { file: f, what, n } of list) {
          const file = (f & 2) | own // each side has two files of its own, so nothing can clash
          if (!p.head.tree.get(file)) continue
          if (what === 'edit') p.edit(file, [{ from: 0, to: 0, text: `${n};` }])
          else if (what === 'rename') p.rename(file, `${file}-${n}.js`)
          else p.remove([file])
        }
        p.seal()
      }
      const theirs = apart(p, run(mine, 0), run(others, 1))
      const [a, b] = [p.version(p.head.id).tree, p.version(theirs).tree]
      const want = [0, 1, 2, 3].map((f) => (f & 1 ? b : a).get(f))
      if (theirs === 0) return
      const plan = p.contains(p.head.id, theirs) ? null : p.planMerge(theirs)
      if (!plan) return
      expect(plan.open).toBe(0)
      p.merge(plan)
      expect([0, 1, 2, 3].map((f) => p.head.tree.get(f))).toEqual(want)
    }), { numRuns: 200 })
  })
})

describe('grouping steps', () => {
  const type = (p: Project, file: number, text: string) => { for (const ch of text) { time += 100; p.edit(file, [{ from: 0, to: 0, text: ch }]) } }
  const draw = (p: Project) => groupSteps(p).map((g) => [g.first, g.last, g.kind])

  test('typing in one file is one point, until a long pause or another file', () => {
    const p = make()
    type(p, 0, 'a b c')
    const one = p.head.id
    expect(one).toBeGreaterThan(1)
    time += 120_000
    type(p, 0, 'd e')
    const two = p.head.id
    type(p, 1, 'x')
    p.create('n.js')
    expect(draw(p)).toEqual([[0, 0, 'start'], [1, one, 'edit'], [one + 1, two, 'edit'], [two + 1, two + 1, 'edit'], [two + 2, two + 2, 'create']])
  })

  test('a snapshot, a fork and a branch are always points of their own', () => {
    const p = make()
    type(p, 0, 'a b c d e f')
    const end = p.head.id
    p.bookmark(2, 'here')
    p.checkout(4)
    type(p, 0, 'x')
    expect(draw(p)).toEqual([[0, 0, 'start'], [1, 2, 'edit'], [3, 4, 'edit'], [5, end, 'edit'], [end + 1, end + 1, 'edit']])
    expect(groupSteps(p).map((g) => g.line)).toEqual([0, 0, 0, 0, end + 1])
  })

  test('hours of steady typing do not become one point', () => {
    const p = make()
    for (let i = 0; i < 600; i++) { time += 900; p.edit(0, [{ from: 0, to: 0, text: 'word word' }]) }
    const groups = groupSteps(p)
    expect(groups.length).toBeGreaterThan(2)
    expect(groups.reduce((n, g) => n + g.steps, 0)).toBe(p.size)
  })
})

test('the first entry with a version of a file can be found', () => {
  const p = make()
  put(p, 0, 'one', 'ONE'); put(p, 1, 'b', 'B'); put(p, 0, 'two', 'TWO'); p.restore(0, [0])
  expect(p.entriesByVersion(0)).toEqual(new Map([[0, 0], [1, 1], [2, 3]]))
})
