import { Project } from '@rootline/core'
import { describe, expect, test } from 'vitest'
import { buildSample } from '../sample.ts'
import { Steps } from '../timeline/steps.ts'
import { answer, type Answer, type Context } from './answer.ts'
import { understand } from './understand.ts'

const NOW = new Date(2026, 0, 7, 20, 30).getTime() // a Wednesday evening
const at = (day: number, h: number, m = 0) => new Date(2026, 0, day, h, m).getTime()
const time = (q: string) => { const t = understand(q, NOW).time; return t && [t.from, t.to] }

describe('times', () => {
  test.each([
    ['what changed today', at(7, 0), NOW],
    ['find the code I wrote yesterday evening', at(6, 17), at(7, 0)],
    ['yesterday', at(6, 0), at(7, 0)],
    ['this morning', at(7, 5), at(7, 12)],
    ['last night', at(6, 20), at(7, 5)],
    ['in the last 20 minutes', NOW - 20 * 60_000, NOW],
    ['in the last hour', NOW - 3_600_000, NOW],
    ['past 2 days', NOW - 2 * 86_400_000, NOW],
    ['this week', at(5, 0), NOW],
    ['last week', new Date(2025, 11, 29).getTime(), at(5, 0)],
    ['on monday', at(5, 0), at(6, 0)],
    ['last friday', at(2, 0), at(3, 0)],
    ['around 10:30', at(7, 10, 10), at(7, 10, 50)],
    ['yesterday at 3 pm', at(6, 14, 40), at(6, 15, 20)],
    ['since 14:00', at(7, 14), NOW],
    ['yesterday before 9:15', at(6, 0), at(6, 9, 15)],
    ['on 2 january', at(2, 0), at(3, 0)],
    ['january 2', at(2, 0), at(3, 0)],
    ['on 2026-01-02', at(2, 0), at(3, 0)],
    ['31 december', new Date(2025, 11, 31).getTime(), new Date(2026, 0, 1).getTime()],
    ['what did I change since monday', at(5, 0), NOW],
    ['since 2 january', at(2, 0), NOW],
    ['after monday', at(6, 0), NOW],
    ['before yesterday', 0, at(6, 0)],
    ['until 3 january', 0, at(3, 0)],
    ['on 3 march 2025', new Date(2025, 2, 3).getTime(), new Date(2025, 2, 4).getTime()],
    ['march 3, 2025', new Date(2025, 2, 3).getTime(), new Date(2025, 2, 4).getTime()],
    ['this wednesday', at(7, 0), NOW],
    ['last wednesday', new Date(2025, 11, 31).getTime(), at(1, 0)],
    ['2 days ago', at(5, 0), at(6, 0)],
    ['an hour ago', NOW - 80 * 60_000, NOW - 40 * 60_000],
    ['in december', new Date(2025, 11, 1).getTime(), at(1, 0)],
    ['between 14:00 and 16:30', at(7, 14), at(7, 16, 30)],
    ['yesterday between 2 and 4 pm', at(6, 14), at(6, 16)],
  ])('%s', (q, from, to) => { expect(time(q)).toEqual([from, to]) })

  test('numbers that are no times', () => {
    for (const q of ['the function add2', 'priority 5', 'when was line 12 written', 'at 99:99', 'on 31 february', 'may I see it']) expect(time(q), q).toBe(null)
  })
})

describe('what is meant', () => {
  const u = (q: string) => { const { action, before, words, line } = understand(q, NOW); return { action, before, words, line } }
  test('the examples of the brief', () => {
    expect(u('Show me the version before I deleted the sorting function.')).toEqual({ action: 'deleted', before: true, words: ['sorting'], line: null })
    expect(u('Find the code I wrote yesterday evening.')).toEqual({ action: 'written', before: false, words: [], line: null })
    expect(u('Show all changes made to the authentication module.')).toEqual({ action: 'changed', before: false, words: ['authentication'], line: null })
  })
  test('others', () => {
    expect(u('when did "get size()" go?')).toMatchObject({ action: 'deleted', words: ['get size()'] })
    expect(u('when was line 12 written')).toMatchObject({ line: 12 })
    expect(u('When did it last work?')).toMatchObject({ action: 'worked', words: [] })
    expect(u('when did it break')).toMatchObject({ action: 'failed' })
    expect(u('which files did I rename')).toMatchObject({ action: 'renamed', words: [] })
    expect(u('how long did I work today')).toMatchObject({ action: 'spent', words: [] })
    expect(u('what did I do in the last hour')).toMatchObject({ action: 'changed', words: [] })
    expect(u('which files change most')).toMatchObject({ action: 'most' })
    expect(u('what are my most recent changes')).toMatchObject({ action: 'changed', words: [] })
    expect(u('when did I add the run function')).toMatchObject({ action: 'written', words: ['run'] })
    expect(u('when did I write the error handler')).toMatchObject({ action: 'written', words: ['error', 'handler'] })
    expect(u('when did I delete the merge function')).toMatchObject({ action: 'deleted', words: ['merge'] })
    expect(u('how long did I work on queue.js')).toMatchObject({ action: 'spent', words: ['queue.js'] })
    expect(u('when did it stop working')).toMatchObject({ action: 'failed', words: [] })
    expect(u('where is upload used')).toMatchObject({ action: 'changed', words: ['upload'] })
    expect(u('asdf')).toMatchObject({ words: ['asdf'] })
  })
})

describe('answers from the sample', () => {
  const p = buildSample(NOW)
  const steps = new Steps(p)
  const ask = (q: string, more: Partial<Context> = {}): Answer => answer(q, { project: p, steps, now: NOW, file: 0, head: p.head.id, ...more })
  const entries = (q: string, more?: Partial<Context>) => ask(q, more).hits.map((h) => h.entry)

  test('before something was deleted: the moment that still has it', () => {
    const a = ask('Show me the version before I deleted the sorting function')
    expect(a.hits.map((h) => h.entry)).toEqual([4]) // it went on the branch, in 6
    expect(a.hits[0]!.code).toContain('.sort(')
    expect(p.text(0, 4)).toContain('.sort(')
    expect(entries('when did get size() go?')).toEqual([9])
    expect(entries('before "get size()" was removed')).toEqual([8])
  })

  test('words, files and times together', () => {
    expect(entries('all changes to the index module')).toEqual([10, 4, 1])
    expect(entries('changes to queue.js')).toEqual([11, 9, 8, 7, 6, 3, 2, 0])
    expect(entries('what did I write in index.js that has while')).toEqual([10])
    expect(entries('what changed in the last 20 minutes')).toEqual([11, 10])
    expect(entries('what did I create')).toEqual([5, 1])
    expect(entries('swap')).toEqual([7, 6])
    expect(entries('clean-up')).toEqual([8]) // the name of a snapshot
  })

  test('it says how it understood the question', () => {
    expect(ask('when did I delete sorting in the queue file today').understood).toBe('Deleted lines with “sorting”, in src/queue.js, today')
    expect(ask('what did I do today').says).toMatch(/^12 moments in 3 files: \d+ lines added, \d+ removed/)
  })

  test('the life of a line', () => {
    const a = ask('when was line 11 written')
    expect(a.hits.map((h) => h.entry)).toEqual([8, 3, 0])
    expect(a.says).toContain('return this.#items.shift()?.item')
    expect(ask('line 99').says).toContain('has 13 lines')
    expect(ask('line 3', { file: null }).says).toContain('Open a file')
  })

  test('runs', () => {
    expect(ask('when did it last work').says).toContain('has not been run')
    const q = buildSample(NOW)
    q.addRun({ entry: 8, file: 1, at: 1, ms: 1, ok: true })
    q.addRun({ entry: 10, file: 1, at: 2, ms: 1, ok: false, error: 'TypeError: x' })
    const a = (s: string) => answer(s, { project: q, steps: new Steps(q), now: NOW, file: 0, head: q.head.id })
    expect(a('when did it last work').hits.map((h) => h.entry)).toEqual([8])
    expect(a('when did it break').hits.map((h) => [h.entry, h.code])).toEqual([[10, 'TypeError: x']])
  })

  test('numbers', () => {
    expect(ask('which files change most').hits.map((h) => h.text)).toEqual(['src/queue.js: 7 steps', 'src/index.js: 2 steps'])
    expect(ask('how long did I work').says).toContain('Breaks of over 5 minutes')
    let now = at(7, 10)
    const q = new Project([['a.js', ''], ['b.js', '']], { now: () => now })
    for (const [file, n] of [[0, 3], [1, 2]] as const) for (let i = 0; i < n; i++) { now += 4 * 60_000; q.edit(file, [{ from: 0, to: 0, text: 'x ' }]); q.seal() }
    const a = (s: string) => answer(s, { project: q, steps: new Steps(q), now: NOW, file: 0, head: q.head.id })
    expect(a('how long did I work on b.js')).toMatchObject({ understood: 'Time spent, in b.js', says: expect.stringContaining('About 8 minutes') })
    expect(a('how long did I work today').says).toContain('About 20 minutes')
    expect(a('which files change most today').hits.map((h) => h.text)).toEqual(['a.js: 3 steps', 'b.js: 2 steps'])
    expect(a('which files change most yesterday')).toMatchObject({ hits: [], says: 'Nothing was changed then.' })
  })

  test('nothing found, nothing understood, and an empty project', () => {
    expect(ask('when did I delete bananas')).toMatchObject({ hits: [], says: 'Nothing in the recorded history fits that.' })
    expect(ask('   ').help).toBe(true)
    expect(ask('show me the').help).toBe(true)
    const e = new Project([], { now: () => NOW })
    expect(answer('what changed today', { project: e, steps: new Steps(e), now: NOW, file: null, head: 0 }).hits.length).toBeLessThanOrEqual(1)
  })
})
