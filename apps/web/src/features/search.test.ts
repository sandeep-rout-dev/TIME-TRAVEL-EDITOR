import { findAll, History, timeSearch } from '@rootline/core'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { play, scenario } from '../../../../packages/core/test/scenario.ts'
import { longHistory } from '../map/testing.ts'
import { placeOfEvent, runSearch, snippet } from './search.ts'

describe('where an event happened', () => {
  const h = new History('I saw a cat today. A cat!', { now: () => 0 })
  h.insert(0, 'A dog and a cat. ')
  h.delete(0, h.head.rope.length)
  h.insert(0, 'nothing left here')
  const [first, gone] = timeSearch(h, 'cat').events
  test('an appearance is the phrase itself', () => {
    expect(placeOfEvent(h, first!, 'cat', true)).toEqual({ from: 8, to: 11, source: 0, at: 8 })
  })
  test('a disappearance is where the phrase was', () => {
    expect(gone).toMatchObject({ version: 2, kind: 'disappeared' })
    expect(placeOfEvent(h, gone!, 'cat', true)).toEqual({ from: 0, to: 0, source: 1, at: 12 })
  })
  test('the list shows a few words around it', () => {
    const p = placeOfEvent(h, first!, 'cat', true)!
    expect(snippet(h, p, 3)).toEqual(['I saw a ', 'cat', ' today. A cat!'])
  })
  test('long surroundings are cut at words', () => {
    const l = new History(`${'word '.repeat(50)}needle ${'more '.repeat(50)}`)
    const [before, , after] = snippet(l, { from: 250, to: 256, source: 0, at: 250 }, 6)
    expect(before).toMatch(/^…(word ){3,8}$/)
    expect(after).toMatch(/^( more){3,8}…$/)
  })
  test('holds for any history', () => {
    fc.assert(fc.property(scenario.map((s) => play(s)), fc.constantFrom('a', 'AB', 'b a'), fc.boolean(), (g, q, cs) => {
      for (const e of timeSearch(g, q, { caseSensitive: cs }).events) {
        const p = placeOfEvent(g, e, q, cs)!
        expect(findAll(g.text(p.source), q, { caseSensitive: cs })).toContain(p.at)
        expect(p.source).toBe(e.kind === 'appeared' ? e.version : g.parent(e.version))
        if (e.kind === 'appeared') expect([p.from, p.to]).toEqual([p.at, p.at + q.length])
        else expect(p.from >= 0 && p.from === p.to && p.to <= g.text(e.version).length).toBe(true)
      }
    }), { numRuns: 300 })
  })
})

describe('running between frames', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  test('reports the finished result, and again after the history grows', async () => {
    const h = longHistory(300, 5)
    const on = vi.fn()
    const run = runSearch(h, 'a', true, on)
    await vi.runAllTimersAsync()
    expect(on.mock.lastCall![1]).toBe(true)
    expect(on.mock.lastCall![0].counts).toEqual([...timeSearch(h, 'a').counts])
    h.insert(0, 'a ')
    run.refresh()
    await vi.runAllTimersAsync()
    expect(on.mock.lastCall![0].counts).toHaveLength(301)
  })
  test('a stopped search never reports again', async () => {
    const on = vi.fn()
    const run = runSearch(longHistory(300, 5), 'a', true, on)
    run.stop()
    run.refresh()
    await vi.runAllTimersAsync()
    expect(on).not.toHaveBeenCalled()
  })
})

test('a match that is no longer there has no place', () => {
  const h = new History('cat', { now: () => 0 })
  h.insert(0, 'x')
  expect(placeOfEvent(h, { version: 1, kind: 'appeared', count: 1 }, 'dog', true)).toBeNull()
})
