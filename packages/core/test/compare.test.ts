// The comparison in bench/compare must be fair: every method gives the same answers.
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { METHODS, type MethodName, wordDiff } from '../bench/compare/methods.ts'
import { essayTrace, scatteredTrace, type Trace } from '../bench/compare/traces.ts'
import { applyChanges } from '../src/index.ts'
import { tokenize } from '../src/diff.ts'

/** Every version's text, worked out the slowest and plainest way. */
function truth(t: Trace): string[] {
  const texts = [t.start]
  for (const { parent, change: c } of t.steps) {
    const p = texts[parent]!
    expect(c.from <= c.to && c.to <= p.length && (c.to > c.from || c.text !== '')).toBe(true)
    texts.push(p.slice(0, c.from) + c.text + p.slice(c.to))
  }
  return texts
}

const count = (text: string, q: string) => {
  let n = 0
  for (let i = text.indexOf(q); i !== -1; i = text.indexOf(q, i + 1)) n++
  return n
}

const traces = fc.tuple(fc.constantFrom(essayTrace, scatteredTrace), fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 2, max: 400 }), fc.integer({ min: 1, max: 1e6 }))
  .map(([make, size, versions, seed]) => make(size, versions, seed))

describe.each(Object.keys(METHODS) as MethodName[])('%s', (name) => {
  test('opens, compares and searches every version exactly as the plain way does', () => {
    fc.assert(fc.property(traces, fc.integer({ min: 0, max: 1e6 }), (t, pick) => {
      const texts = truth(t)
      const m = METHODS[name]()
      m.start(t.start)
      for (const s of t.steps) m.edit(s.parent, s.change)
      texts.forEach((text, v) => expect(m.open(v)).toBe(text))
      const [a, b] = [pick % texts.length, (pick * 7919) % texts.length]
      expect(applyChanges(texts[a]!, texts[b]!, m.compare(a, b))).toBe(texts[b])
      const q = 'the'
      expect(m.count(q)).toEqual(texts.map((x) => count(x, q)))
    }), { numRuns: 60 })
  })
})

test.each(Object.keys(METHODS) as MethodName[])('%s counts matches that overlap', (name) => {
  const m = METHODS[name]()
  m.start('aaaa')
  m.edit(0, { from: 4, to: 4, text: 'a' })
  expect(m.count('aa')).toEqual([3, 4])
})

// Rootline must not win because the others were written badly. Each margin is far wider than the
// noise of a busy machine: the careless version would miss it many times over.
describe('the simple methods are given their best form', () => {
  /** The fastest of eight rounds: other programs can only make a round slower. */
  const time = (times: number, act: () => unknown) => Math.min(...Array.from({ length: 8 }, () => {
    const t = performance.now()
    for (let i = 0; i < times; i++) act()
    return (performance.now() - t) / times
  }))
  const built = (name: MethodName, t: Trace) => {
    const m = METHODS[name]()
    m.start(t.start)
    for (const s of t.steps) m.edit(s.parent, s.change)
    return m
  }
  test('a full copy is opened without any work', () => {
    const m = built('copies', scatteredTrace(1_000_000, 20, 1))
    const copying = time(5, () => JSON.parse(JSON.stringify(m.open(5))))
    expect(time(2000, () => m.open(5))).toBeLessThan(copying / 10)
  })
  test('a list of changes keeps the newest text ready, and regular copies shorten the replay', () => {
    const t = essayTrace(20_000, 4000, 5)
    const [plain, every100] = [built('changes', t), built('changes100', t)]
    const replay = time(5, () => plain.open(3998))
    expect(time(2000, () => plain.open(3999))).toBeLessThan(replay / 10)
    expect(time(5, () => every100.open(3998))).toBeLessThan(replay / 4)
  })
  test('comparing two whole texts skips what they share at both ends', () => {
    const a = essayTrace(500_000, 2, 1).start
    const b = `${a.slice(0, 250_000)} new words ${a.slice(250_000)}`
    expect(wordDiff(a, b).length).toBeGreaterThan(0)
    expect(time(2, () => wordDiff(a, b))).toBeLessThan(time(2, () => [tokenize(a, 'word'), tokenize(b, 'word')]) / 2)
  })
})

describe('traces', () => {
  test('are the same every time, and branch now and then', () => {
    const t = essayTrace(10_000, 3000, 1)
    expect(essayTrace(10_000, 3000, 1)).toEqual(t)
    expect(t.steps).toHaveLength(2999)
    expect(t.start).toHaveLength(10_000)
    const jumps = t.steps.filter((s, i) => s.parent !== i).length
    expect(jumps).toBeGreaterThan(2)
    expect(jumps).toBeLessThan(30)
    expect(scatteredTrace(10_000, 3000, 1).steps.filter((s, i) => s.parent !== i).length).toBeGreaterThan(2)
  })
  test('the essay is written with its own sentences, mostly a word at a time', () => {
    const essay = readFileSync(new URL('../bench/compare/essay.txt', import.meta.url), 'utf8')
    const t = essayTrace(2000, 2000, 3)
    const added = t.steps.map((s) => s.change.text).filter(Boolean)
    const words = added.filter((x) => /^\S+\s?$/.test(x)).length
    expect(words / added.length).toBeGreaterThan(0.6)
    const long = added.filter((x) => x.length > 40)
    expect(long.length).toBeGreaterThan(0)
    for (const x of long) expect(essay).toContain(x.trim())
    expect(t.steps.some((s) => s.change.to > s.change.from && s.change.text !== '')).toBe(true) // rewrites
  })
  test('scattered edits land all over the text', () => {
    const t = scatteredTrace(100_000, 1000, 2)
    const places = t.steps.map((s) => Math.floor(s.change.from / 10_000))
    expect(new Set(places).size).toBeGreaterThanOrEqual(9)
  })
})

describe('the runner', () => {
  test('summaries', async () => {
    const { median, range, unsteady, agree } = await import('../bench/compare/stats.ts')
    expect([median([3, 1, 2]), median([4, 1, 2, 3]), range([3, 1, 2])]).toEqual([2, 2.5, [1, 3]])
    expect(unsteady([10, 10.5, 9.8, 14, 10, 7])).toEqual([3, 5])
    expect(() => agree({ ours: 'a', copies: 'a' })).not.toThrow()
    expect(() => agree({ ours: 'a', copies: 'a', changes: 'b' })).toThrow('the methods disagree: ours, copies / changes')
  })

  test('copies really are copies: their memory is at least their text', async () => {
    const { execFileSync } = await import('node:child_process')
    const run = (method: string) => JSON.parse(execFileSync(process.execPath, ['--expose-gc', '--no-warnings', new URL('../bench/compare/measure.ts', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), method, 'essay', '100000', '300', '7'], { encoding: 'utf8' }))
    const copies = run('copies')
    const ours = run('ours')
    expect(copies.bytes).toBeGreaterThan(100_000 * 300 * 0.95)
    expect(ours.bytes).toBeLessThan(copies.bytes / 10)
    expect(ours.answer).toBe(copies.answer)
    // Rootline's own memory, measured a second time by a program that shares no code with the benchmark's.
    const at = (path: string) => JSON.stringify(new URL(path, import.meta.url).href)
    const again = Number(execFileSync(process.execPath, ['--expose-gc', '--no-warnings', '--input-type=module', '-e', `
      const { History } = await import(${at('../src/index.ts')})
      const { essayTrace } = await import(${at('../bench/compare/traces.ts')})
      const t = essayTrace(100000, 300, 7)
      const build = () => { const h = new History(t.start, { now: () => 0 }); for (const s of t.steps) { if (h.head.id !== s.parent) h.checkout(s.parent); h.apply([s.change]); h.seal() } return h }
      build()
      gc(); gc(); const before = process.memoryUsage().heapUsed
      const h = build()
      gc(); gc(); console.log(process.memoryUsage().heapUsed - before + 0 * h.size)`], { encoding: 'utf8' }))
    expect(ours.bytes / again).toBeGreaterThan(0.75)
    expect(ours.bytes / again).toBeLessThan(1.35)
  }, 120_000)

  test('a small run makes a complete result file, and can be resumed', async () => {
    const { mkdtempSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const { runAll } = await import('../bench/compare/run.ts')
    const out = join(mkdtempSync(join(tmpdir(), 'bench-')), 'r.json')
    const options = { sizes: [2000], versions: [60], traces: ['scattered'], runs: 2, out, log: () => {}, busy: () => null }
    runAll(options)
    const first = JSON.parse(readFileSync(out, 'utf8'))
    expect(first.cells).toHaveLength(4)
    for (const c of first.cells) expect(c.runs).toHaveLength(2)
    expect(first.machine.processor).toBeTruthy()
    runAll(options) // nothing left to do
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(first)
  }, 300_000)

  test('waits for a quiet machine, and throws away a run that was disturbed', async () => {
    const { whenQuiet } = await import('../bench/compare/quiet.ts')
    // Before: busy, busy, quiet. After the first run: busy. Before the second: quiet. After it: quiet.
    const answers = ['busy', 'busy', null, 'busy', null, null]
    let waits = 0
    let runs = 0
    const got = whenQuiet(() => ++runs, { busy: () => answers.shift()!, wait: () => { waits++ } })
    expect({ got, waits, left: answers.length }).toEqual({ got: { value: 2, disturbed: 1 }, waits: 2, left: 0 })
  })

  test('a failure counts only when the machine was quiet', async () => {
    const { whenQuiet } = await import('../bench/compare/quiet.ts')
    const fail = () => { throw new Error('too slow') }
    const once = [null, 'busy', null, null]
    let tries = 0
    expect(() => whenQuiet(() => { tries++; fail() }, { busy: () => once.shift()!, wait: () => {} })).toThrow('too slow')
    expect(tries).toBe(2)
  })

  test('names what makes the machine busy', async () => {
    const { judge } = await import('../bench/compare/quiet.ts')
    expect(judge({ load: 0.05, free: 8e9 })).toBeNull()
    expect(judge({ load: 0.5, free: 8e9 })).toMatch(/processor.*50%/)
    expect(judge({ load: 0.05, free: 1e9 })).toMatch(/1\.0 GB/)
  })
})
