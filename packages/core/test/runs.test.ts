import 'fake-indexeddb/auto'
import fc from 'fast-check'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, test } from 'vitest'
import { BreakSearch, exportProject, importProject, MOST_RUNS, Project, ProjectAssembler, ProjectStore, ProjectWriter, type Run } from '../src/index.ts'

const run = (entry: number, more: Partial<Run> = {}): Run => ({ entry, file: 0, at: 5, ms: 1.5, ok: true, ...more })
const bad = (entry: number) => run(entry, { ok: false, error: 'TypeError: x', where: { file: 0, line: 3 } })

describe('recorded runs', () => {
  const made = () => {
    const p = new Project([['a.js', 'let a']], { now: () => 1 })
    p.edit(0, [{ from: 5, to: 5, text: 'b' }])
    return p
  }

  test('a run belongs to an entry that no longer changes', () => {
    const p = made()
    expect(p.head.sealed).toBe(false)
    p.addRun(run(1))
    expect(p.head.sealed).toBe(true)
    expect(p.runs).toEqual([run(1)])
    expect(() => p.addRun(run(9))).toThrow(RangeError)
    expect(() => p.addRun(run(0, { file: 4 }))).toThrow(RangeError)
  })

  test('only the newest are kept', () => {
    const p = made()
    for (let i = 0; i < MOST_RUNS + 5; i++) p.addRun(run(0, { at: i }))
    expect([p.runs.length, p.runs[0]!.at]).toEqual([MOST_RUNS, 5])
  })

  test('they are stored, come back, and are in a downloaded project', async () => {
    const store = await ProjectStore.open(new IDBFactory())
    const p = made()
    const id = await store.add('Demo', p)
    p.addRun(bad(1))
    await store.save(id, p)
    const loaded = (await store.load(id)).project
    expect(loaded.runs).toEqual([bad(1)])
    await store.prune(id, loaded)
    expect((await store.load(id)).project.runs).toEqual([bad(1)])
    expect(importProject(JSON.parse(exportProject(p, 'x'))).project.runs).toEqual([bad(1)])
  })

  test('they go to another thread and back', () => {
    const p = made()
    p.addRun(bad(0))
    const writer = new ProjectWriter(p)
    writer.confirm(writer.collect())
    const s = structuredClone(writer.snapshot())
    const parts = new ProjectAssembler(s.files)
    for (const { file, batch } of s.files) {
      parts.addNodes(file, batch.nodes)
      parts.putVersions(file, batch.versions)
    }
    parts.addEntries(s.entries)
    expect(parts.finish(s).project.runs).toEqual([bad(0)])
  })

  test('projects from before are fine, and nonsense in a file is left out', () => {
    const data = JSON.parse(exportProject(made(), 'x'))
    delete data.runs
    expect(importProject(data).project.runs).toEqual([])
    const good = { ...bad(1), extra: 'x' }
    data.runs = [null, 5, { entry: 99, file: 0, at: 1, ms: 1, ok: true }, run(0, { file: 7 }), run(0, { at: -1 }), run(0, { ms: Number.NaN }), { ...run(0), ok: 'yes' }, { ...bad(0), error: 7 }, run(0, { where: { file: 9, line: 1 } }), good]
    expect(importProject(data).project.runs).toEqual([bad(1)])
    data.runs = 'x'
    expect(importProject(data).project.runs).toEqual([])
    data.runs = [{ ...bad(0), error: 'x'.repeat(100_000) }]
    expect(importProject(data).project.runs[0]!.error!.length).toBeLessThanOrEqual(2000)
  })
})

describe('finding where it broke', () => {
  const search = (works: readonly boolean[], known: readonly number[] = []) => {
    const s = new BreakSearch(works.length, new Map(known.map((i) => [i, works[i]!])))
    const tried: number[] = []
    for (let i = s.next(); i !== null; i = s.next()) {
      expect(tried).not.toContain(i)
      expect(known).not.toContain(i)
      tried.push(i)
      s.tell(i, works[i]!)
    }
    return { tried, found: s.found }
  }

  test('between two neighbours', () => {
    expect(search([true, true, true, false, false, false, false, false]).found).toEqual({ good: 2, bad: 3 })
    expect(search([true, false]).found).toEqual({ good: 0, bad: 1 })
    expect(search([false, false, false]).found).toBe('never')
    expect(search([false]).found).toBe('never')
  })

  test('few tries, and none for what is known', () => {
    const works = Array.from({ length: 5000 }, (_, i) => i < 1234)
    const { tried, found } = search(works)
    expect(found).toEqual({ good: 1233, bad: 1234 })
    expect(tried.length).toBeLessThanOrEqual(26)
    expect(search(works, [1233, 1234, 4999]).tried).toEqual([])
    expect(search(works, [1230, 1240, 4999]).tried.length).toBeLessThanOrEqual(4)
  })

  test('whatever happened in between, the two are neighbours and were both tried', () => {
    fc.assert(fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 80 }), fc.array(fc.nat(79), { maxLength: 8 }), (before, some) => {
      const works = [...before, false]
      const known = [...new Set(some.filter((i) => i < works.length))]
      const { found, tried } = search(works, known)
      if (found === 'never') {
        expect([0, ...tried, ...known].filter((i) => works[i])).toEqual([])
        return
      }
      expect(found!.bad).toBe(found!.good + 1)
      expect([works[found!.good], works[found!.bad]]).toEqual([true, false])
    }))
  })
})
