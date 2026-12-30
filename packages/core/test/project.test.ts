import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { History, Project, type ProjectOptions } from '../src/index.ts'

let time = 0
const clock: ProjectOptions = { now: () => time }
const make = (files: [string, string][] = [['src/main.js', 'let a = 1'], ['readme.md', 'Hello']]) => {
  time = 1000
  return new Project(files, clock)
}
const state = (p: Project, id = p.head.id) => Object.fromEntries(p.files(id).map((f) => [f.path, p.text(f.file, id)]))
const type = (p: Project, file: number, at: number, text: string) => { for (const [i, ch] of [...text].entries()) p.edit(file, [{ from: at + i, to: at + i, text: ch }]) }

describe('editing', () => {
  test('a new project has one entry holding its files, sorted by path', () => {
    const p = make()
    expect([p.size, p.head.kind]).toEqual([1, 'start'])
    expect(p.files().map((f) => f.path)).toEqual(['readme.md', 'src/main.js'])
    expect(state(p)).toEqual({ 'src/main.js': 'let a = 1', 'readme.md': 'Hello' })
  })

  test('typing in one file is one entry', () => {
    const p = make()
    type(p, 0, 9, '23')
    expect(p.size).toBe(2)
    expect(p.head).toMatchObject({ kind: 'edit', changes: [{ file: 0, to: { path: 'src/main.js', version: 1 } }], sealed: false })
    expect(p.text(0)).toBe('let a = 123')
    expect(p.text(0, 0)).toBe('let a = 1')
  })

  test('the entry carries the time of the last key', () => {
    const p = make()
    type(p, 0, 9, '2')
    time = 1500
    type(p, 0, 10, '3')
    expect([p.size, p.head.createdAt, p.head.updatedAt]).toEqual([2, 1000, 1500])
  })

  test('an edit that changes nothing adds nothing', () => {
    const p = make()
    p.edit(0, [{ from: 1, to: 1, text: '' }])
    expect(p.size).toBe(1)
  })

  test('typing in a file, then another, then the first again gives three entries', () => {
    const p = make()
    type(p, 0, 9, '2')
    type(p, 1, 5, '!')
    type(p, 0, 10, '3')
    expect(p.size).toBe(4)
    expect(state(p, 1)).toEqual({ 'src/main.js': 'let a = 12', 'readme.md': 'Hello' })
    expect(state(p, 2)).toEqual({ 'src/main.js': 'let a = 12', 'readme.md': 'Hello!' })
    expect(state(p)).toEqual({ 'src/main.js': 'let a = 123', 'readme.md': 'Hello!' })
  })

  test('an entry closes when something else happens to the project', () => {
    const p = make()
    type(p, 0, 9, '2')
    p.create('b.js')
    type(p, 0, 10, '3')
    expect(state(p, 1)).toEqual({ 'src/main.js': 'let a = 12', 'readme.md': 'Hello' })
    expect(p.version(1).sealed).toBe(true)
  })

  test('a paste is an entry of its own', () => {
    const p = make()
    p.edit(0, [{ from: 9, to: 9, text: '000' }])
    expect(p.head.sealed).toBe(true)
    type(p, 0, 12, '1')
    expect(p.size).toBe(3)
  })

  test('a rejected edit leaves the project as it was', () => {
    const p = make()
    expect(() => p.edit(0, [{ from: 5, to: 99, text: 'x' }])).toThrow(RangeError)
    expect(() => p.edit(7, [])).toThrow('no file 7')
    expect(p.size).toBe(1)
  })
})

describe('files', () => {
  test('a renamed file keeps its history', () => {
    const p = make()
    type(p, 0, 9, '2')
    p.rename(0, 'src/app.js')
    expect(p.head.kind).toBe('rename')
    expect(state(p)).toEqual({ 'src/app.js': 'let a = 12', 'readme.md': 'Hello' })
    expect(state(p, 1)).toHaveProperty(['src/main.js'])
    expect(p.history(0).size).toBe(2)
  })

  test('moving a folder is one entry', () => {
    const p = make([['src/a.js', 'a'], ['src/lib/b.js', 'b'], ['srcs.js', 'c']])
    p.moveFolder('src', 'app')
    expect([p.size, p.head.kind]).toEqual([2, 'move'])
    expect(Object.keys(state(p))).toEqual(['app/a.js', 'app/lib/b.js', 'srcs.js'])
  })

  test('a deleted file is gone now and still there before', () => {
    const p = make()
    p.remove([1])
    expect(Object.keys(state(p))).toEqual(['src/main.js'])
    expect(state(p, 0)['readme.md']).toBe('Hello')
    expect(() => p.text(1)).toThrow('file 1 is not in entry 1')
    expect(() => p.edit(1, [{ from: 0, to: 0, text: 'x' }])).toThrow('file 1 is not in entry 1')
  })

  test('a new file at the path of a deleted one is another file', () => {
    const p = make()
    p.remove([1])
    const file = p.create('readme.md', 'New')
    expect(file).toBe(2)
    expect([p.find('readme.md'), p.find('readme.md', 0), p.find('nothing')]).toEqual([2, 1, null])
  })

  test.each([
    ['taken', 'readme.md', 'readme.md already exists'],
    ['taken by a folder', 'src', 'src is a folder'],
    ['inside a file', 'readme.md/x.js', 'readme.md is a file'],
    ['empty', ' / ', 'needs a name'],
    ['outside the project', '../x.js', 'cannot contain'],
    ['with a control character', 'a\nb', 'cannot contain'],
  ])('a path that is %s is refused', (_, path, message) => {
    const p = make()
    expect(() => p.create(path)).toThrow(message)
    if (path !== 'src') expect(() => p.rename(0, path)).toThrow(message)
    expect(p.size).toBe(1)
  })

  test('paths are tidied', () => {
    const p = make([])
    p.create('/src\\cafe\u0301//a.js ')
    expect(Object.keys(state(p))).toEqual(['src/caf\u00e9/a.js'])
  })

  test('a file can take the name of the folder it leaves empty', () => {
    const p = make()
    p.rename(0, 'src')
    expect(Object.keys(state(p))).toEqual(['readme.md', 'src'])
  })

  test('moving a folder that is not there is refused', () => {
    expect(() => make().moveFolder('lib', 'x')).toThrow('no folder lib')
  })

  test('renaming to the same path adds nothing', () => {
    const p = make()
    p.rename(0, 'src/main.js')
    expect(p.size).toBe(1)
  })
})

describe('going back', () => {
  test('every file goes back together, and editing there starts a branch', () => {
    const p = make()
    type(p, 0, 9, '2')
    type(p, 1, 5, '!')
    p.create('b.js', 'b')
    p.checkout(1)
    expect(state(p)).toEqual({ 'src/main.js': 'let a = 12', 'readme.md': 'Hello' })
    type(p, 0, 10, '9')
    expect(p.head).toMatchObject({ id: 4, parents: [1] })
    expect(p.lines()).toEqual([0, 4])
    expect(state(p, 3)).toEqual({ 'src/main.js': 'let a = 12', 'readme.md': 'Hello!', 'b.js': 'b' })
  })

  test('undo and redo move through files', () => {
    const p = make()
    type(p, 0, 9, '2')
    type(p, 1, 5, '!')
    p.undo()
    expect(state(p)['readme.md']).toBe('Hello')
    p.undo()
    expect(state(p)['src/main.js']).toBe('let a = 1')
    p.redo(); p.redo()
    expect(state(p)).toEqual({ 'src/main.js': 'let a = 12', 'readme.md': 'Hello!' })
  })

  test('restoring brings the project back as a new entry, and nothing is lost', () => {
    const p = make()
    type(p, 0, 9, '2')
    p.remove([1])
    p.create('b.js', 'b')
    p.restore(0)
    expect(p.head).toMatchObject({ id: 4, parents: [3], kind: 'restore' })
    expect(state(p)).toEqual(state(p, 0))
    expect(p.history(0).size).toBe(2) // no text was copied
    expect(state(p, 3)).toEqual({ 'src/main.js': 'let a = 12', 'b.js': 'b' })
    type(p, 0, 9, '7')
    expect(p.text(0)).toBe('let a = 17')
    expect(p.text(0, 1)).toBe('let a = 12')
  })

  test('one file can be restored on its own', () => {
    const p = make()
    type(p, 0, 9, '2')
    type(p, 1, 5, '!')
    p.restore(0, [0])
    expect(state(p)).toEqual({ 'src/main.js': 'let a = 1', 'readme.md': 'Hello!' })
  })

  test('restoring a file whose path is used by another is refused', () => {
    const p = make()
    p.remove([1])
    p.create('readme.md', 'New')
    expect(() => p.restore(0, [1])).toThrow('readme.md already exists')
    expect(p.size).toBe(3)
  })

  test('two entries can be compared', () => {
    const p = make()
    type(p, 0, 9, '2')
    p.rename(1, 'about.md')
    p.create('b.js')
    expect(p.compare(0, 3)).toEqual([
      { file: 0, before: { path: 'src/main.js', version: 0 }, after: { path: 'src/main.js', version: 1 } },
      { file: 1, before: { path: 'readme.md', version: 0 }, after: { path: 'about.md', version: 0 } },
      { file: 2, before: null, after: { path: 'b.js', version: 0 } },
    ])
    expect(p.compare(2, 2)).toEqual([])
  })

  test('entries can be bookmarked and lines named, as in one text', () => {
    const p = make()
    type(p, 0, 9, '2')
    p.bookmark(1, 'works')
    expect([p.version(1).label, p.version(1).sealed]).toEqual(['works', true])
    type(p, 0, 10, '3')
    expect(state(p, 1)['src/main.js']).toBe('let a = 12')
    p.nameLine(0, 'trunk')
    expect(p.lineName(0)).toBe('trunk')
  })
})

test('an old document becomes a project with one file and the same history', () => {
  time = 1000
  const h = new History('one', clock)
  h.insert(3, ' two'); h.checkout(0); h.insert(0, 'zero '); h.merge(2, 1)
  h.bookmark(1, 'kept'); h.nameLine(2, 'other'); h.checkout(1)
  const p = Project.fromHistory(h, 'Notes.txt', clock)
  expect([p.size, p.head.id, p.version(1).label, p.lineName(2)]).toEqual([4, 1, 'kept', 'other'])
  expect(p.lines()).toEqual(h.lines())
  for (let id = 0; id < h.size; id++) {
    expect(state(p, id)).toEqual({ 'Notes.txt': h.text(id) })
    expect(p.version(id)).toMatchObject({ parents: h.version(id).parents, createdAt: h.version(id).createdAt, updatedAt: h.version(id).updatedAt })
  }
  expect([0, 1, 3].map((id) => p.version(id).kind)).toEqual(['start', 'edit', 'merge'])
})

test('random work: every entry keeps the state it had when it was left', () => {
  const n = fc.nat(9999)
  const action = fc.oneof(
    { weight: 6, arbitrary: fc.record({ do: fc.constant('type'), x: n, y: n, text: fc.constantFrom('a', 'b', ' ', '\n', 'pasted') }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constantFrom('cut', 'create', 'rename', 'remove', 'move', 'wait', 'seal'), x: n, y: n, text: fc.constant('') }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constantFrom('checkout', 'undo', 'redo', 'restore', 'restoreOne'), x: n, y: n, text: fc.constant('') }) },
  )
  const paths = ['a.js', 'b.js', 'lib/a.js', 'lib/b.js', 'lib/deep/c.js', 'x/a.js']
  fc.assert(fc.property(fc.array(action, { maxLength: 50, size: 'max' }), (actions) => {
    time = 0
    const p = new Project([['a.js', 'start']], { ...clock, maxLeaf: 4 })
    type State = Map<number, [path: string, text: string]>
    const kept = new Map<number, State>([[0, new Map([[0, ['a.js', 'start']]])]])
    const plain = (s: State) => [...s].sort((a, b) => a[0] - b[0])
    const actual = (id: number) => p.files(id).map((f): [number, [string, string]] => [f.file, [f.path, p.text(f.file, id)]]).sort((a, b) => a[0] - b[0])
    for (const { do: what, x, y, text } of actions) {
      const now: State = new Map(kept.get(p.head.id))
      const files = [...now.keys()]
      const file = files[x % Math.max(1, files.length)]
      const id = y % p.size
      const free = (path: string, but?: number) => ![...now].some(([f, [q]]) => f !== but && q === path)
      const path = paths[y % paths.length]!
      if (what === 'type' && file !== undefined) {
        const [q, old] = now.get(file)!
        const at = y % (old.length + 1)
        p.edit(file, [{ from: at, to: at, text }])
        now.set(file, [q, old.slice(0, at) + text + old.slice(at)])
      } else if (what === 'cut' && file !== undefined) {
        const [q, old] = now.get(file)!
        const at = y % (old.length + 1)
        p.edit(file, [{ from: at, to: Math.min(old.length, at + 2), text: '' }])
        now.set(file, [q, old.slice(0, at) + old.slice(at + 2)])
      } else if (what === 'create' && free(path)) now.set(p.create(path, 'new'), [path, 'new'])
      else if (what === 'rename' && file !== undefined && free(path, file)) {
        p.rename(file, path)
        now.set(file, [path, now.get(file)![1]])
      } else if (what === 'remove' && file !== undefined) {
        p.remove([file])
        now.delete(file)
      } else if (what === 'move' && [...now.values()].some(([q]) => q.startsWith('lib/')) && ![...now.values()].some(([q]) => q.startsWith('y/'))) {
        p.moveFolder('lib', 'y')
        for (const [f, [q, t]] of now) if (q.startsWith('lib/')) now.set(f, [`y/${q.slice(4)}`, t])
      } else if (what === 'wait') time += 5000
      else if (what === 'seal') p.seal()
      else if (what === 'checkout' || what === 'undo' || what === 'redo') {
        if (what === 'checkout') p.checkout(id)
        else p[what]()
        expect(actual(p.head.id)).toEqual(plain(kept.get(p.head.id)!))
        continue
      } else if (what === 'restore') {
        p.restore(id)
        kept.set(p.head.id, new Map(kept.get(id)))
        continue
      } else if (what === 'restoreOne' && file !== undefined) {
        const then = kept.get(id)!.get(file)
        if (then && !free(then[0], file)) continue
        p.restore(id, [file])
        if (then) now.set(file, then)
        else now.delete(file)
      } else continue
      kept.set(p.head.id, now)
    }
    for (let id = 0; id < p.size; id++) expect(actual(id)).toEqual(plain(kept.get(id)!))
  }), { numRuns: 300 })
})
