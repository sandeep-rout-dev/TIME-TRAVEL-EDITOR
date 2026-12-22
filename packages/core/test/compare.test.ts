// The comparison in bench/compare must be fair: every method gives the same answers.
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { METHODS, type MethodName, own, wordDiff } from '../bench/compare/methods.ts'
import { MEASURE } from '../bench/compare/run.ts'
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

test.each(Object.keys(METHODS) as MethodName[])('%s counts matches that an edit joins or breaks', (name) => {
  const text = (max: number) => fc.string({ unit: fc.constantFrom('a', 'b'), maxLength: max })
  fc.assert(fc.property(text(12), fc.array(fc.tuple(fc.nat(), fc.nat(), fc.nat(4), text(3)), { maxLength: 12 }), text(4).filter(Boolean), (start, edits, q) => {
    const m = METHODS[name]()
    m.start(start)
    const texts = [start]
    for (const [p, at, cut, added] of edits) {
      const parent = p % texts.length
      const old = texts[parent]!
      const from = at % (old.length + 1)
      const to = Math.min(old.length, from + cut)
      if (from === to && !added) continue
      m.edit(parent, { from, to, text: added })
      texts.push(old.slice(0, from) + added + old.slice(to))
    }
    expect(m.count(q)).toEqual(texts.map((x) => count(x, q)))
  }), { numRuns: 300 })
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
  test('a real copy is made the quick way', () => {
    const a = essayTrace(1_000_000, 2, 1).start
    const edited = () => `${a.slice(0, 400_000)}x${a.slice(400_000)}`
    expect(own(edited())).toBe(edited())
    expect(time(5, () => own(edited()))).toBeLessThan(time(5, () => JSON.parse(JSON.stringify(edited()))) / 1.7)
  })
  test('a list of changes undoes and redoes in place, never copying the text at each step', () => {
    const t = essayTrace(1_000_000, 3000, 5)
    for (const name of ['changes', 'changes100'] as const) {
      const m = built(name, t)
      const copy = time(3, () => own(`${t.start.slice(0, 500_000)}x${t.start.slice(500_000)}`))
      expect(time(1, () => m.open(1500)), name).toBeLessThan(copy * 40) // 1,500 steps, not 1,500 copies
      const from = [2990, 5, 2800]
      let i = 0
      expect(time(1, () => m.edit(from[i++ % 3]!, { from: 9, to: 9, text: 'x' })), name).toBeLessThan(copy * 40)
      expect(time(1, () => m.count('the ')), name).toBeLessThan(copy * 100)
    }
  }, 60_000)
  test('a text comparison finds what changed, also between distant versions', () => {
    const t = essayTrace(100_000, 3000, 5)
    const m = built('changes', t)
    const marked = m.compare(200, 2900).reduce((n, c) => n + c.aTo - c.aFrom + c.bTo - c.bFrom, 0)
    const best = built('ours', t).compare(200, 2900).reduce((n, c) => n + c.aTo - c.aFrom + c.bTo - c.bFrom, 0)
    expect(marked).toBeLessThan(best * 2)
  })
  test('a list of changes is searched around its edits, not all over again', () => {
    const m = built('changes', scatteredTrace(500_000, 200, 1))
    const text = m.open(199)
    const once = time(3, () => text.split('the ').length)
    expect(time(1, () => m.count('the '))).toBeLessThan(once * 200 / 2)
  })
  test('a list of changes keeps the newest text ready, and regular copies shorten the replay', () => {
    const t = essayTrace(20_000, 4000, 5)
    const [plain, every100] = [built('changes', t), built('changes100', t)]
    const replay = time(20, () => plain.open(1998))
    expect(time(200, () => plain.open(3999))).toBeLessThan(replay / 3)
    expect(time(200, () => every100.open(1998))).toBeLessThan(replay / 3)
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
  test('the sample text is plain letters, which cost a full copy one byte each', () => {
    // A single arrow or emoji makes JavaScript store the whole copy with two bytes per letter.
    const essay = readFileSync(new URL('../bench/compare/essay.txt', import.meta.url), 'utf8')
    expect([...essay].filter((c) => c.charCodeAt(0) > 255)).toEqual([])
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
    expect(unsteady([[10, 10], [10.5, 10], [9.8, 10], [14, 10], [10, 10], [10, 7]])).toEqual([3, 5]) // before or after
    expect(() => agree({ ours: 'a', copies: 'a' })).not.toThrow()
    expect(() => agree({ ours: 'a', copies: 'a', changes: 'b' })).toThrow('the methods disagree: ours, copies / changes')
  })

  test('copies really are copies: their memory is at least their text', async () => {
    const { execFileSync } = await import('node:child_process')
    const run = (method: string) => JSON.parse(execFileSync(process.execPath, [...MEASURE, method, 'essay', '100000', '300', '7'], { encoding: 'utf8' }))
    const copies = run('copies')
    const ours = run('ours')
    expect(copies.bytes).toBeGreaterThan(100_000 * 300 * 0.95)
    expect(copies.bytes).toBeLessThan(100_000 * 300 * 1.1) // and no more than their text
    expect(ours.bytes).toBeLessThan(copies.bytes / 10)
    expect(ours.answer).toBe(copies.answer)
    // Rootline's own memory, measured a second time by a program that shares no code with the benchmark's.
    const at = (path: string) => JSON.stringify(new URL(path, import.meta.url).href)
    const again = Number(execFileSync(process.execPath, ['--expose-gc', '--no-warnings', '--input-type=module', '-e', `
      const { History } = await import(${at('../src/index.ts')})
      const { essayTrace } = await import(${at('../bench/compare/traces.ts')})
      const build = (t) => { const h = new History(t.start, { now: () => 0 }); for (const s of t.steps) { if (h.head.id !== s.parent) h.checkout(s.parent); h.apply([s.change]); h.seal() } return h }
      const fresh = () => build(JSON.parse(JSON.stringify(essayTrace(100000, 300, 7)))) // nothing but the history survives
      const all = [fresh(), fresh()]
      const read = async () => { for (let i = 0; i < 10; i++) { gc(); await new Promise((ok) => setImmediate(ok)) } return process.memoryUsage().heapUsed }
      const before = await read()
      for (let i = 0; i < 10; i++) all.push(fresh())
      console.log((await read() - before) / 10 + 0 * all.length)`], { encoding: 'utf8' }))
    expect(ours.bytes / again).toBeGreaterThan(0.93)
    expect(ours.bytes / again).toBeLessThan(1.12)
  }, 120_000)

  test('memory is what a list of changes must hold: two texts and its changes', async () => {
    const { execFileSync } = await import('node:child_process')
    const { bytes } = JSON.parse(execFileSync(process.execPath, [...MEASURE, 'changes', 'scattered', '1000000', '10000', '7'], { encoding: 'utf8' })) as { bytes: number }
    const records = 10_000 * 6 * 4 // six fields of at least four bytes
    expect(bytes).toBeGreaterThan(2_000_000 + records)
    expect(bytes).toBeLessThan(2_000_000 + 10 * records)
  }, 120_000)

  test('memory counts every text a method holds, also when texts are long and versions few', async () => {
    const { execFileSync } = await import('node:child_process')
    const { letters } = await import('../bench/compare/stats.ts')
    const t = essayTrace(1_000_000, 100, 7)
    for (const method of Object.keys(METHODS) as MethodName[]) {
      const { bytes } = JSON.parse(execFileSync(process.execPath, [...MEASURE, method, 'essay', '1000000', '100', '7'], { encoding: 'utf8' })) as { bytes: number }
      expect(bytes, method).toBeGreaterThanOrEqual(letters(method, t))
      expect(bytes, method).toBeLessThan(letters(method, t) + 2_000_000)
      if (method === 'ours') expect(bytes).toBeGreaterThan(2_500_000) // its text as well as its tree: about 8,000 nodes of 200 bytes
    }
    expect(letters('copies', { start: 'abcd', steps: [{ parent: 0, change: { from: 0, to: 2, text: 'x' } }, { parent: 0, change: { from: 0, to: 0, text: 'yz' } }] })).toBe(4 + 3 + 6)
    expect(letters('changes', { start: 'abcd', steps: [{ parent: 0, change: { from: 0, to: 2, text: 'x' } }] })).toBe(4 + 3)
  }, 120_000)

  test('a measurement that fails stops the run instead of becoming a result', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const { runAll } = await import('../bench/compare/run.ts')
    const out = join(mkdtempSync(join(tmpdir(), 'bench-')), 'r.json')
    expect(() => runAll({ sizes: [2000], versions: [60], traces: ['nonsense'], runs: 1, out, log: () => {}, busy: () => null })).toThrow('unknown trace')
  }, 60_000)

  test('a small run makes a complete result file, and can be resumed', async () => {
    const { mkdtempSync, readFileSync, writeFileSync } = await import('node:fs')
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
    for (const c of first.cells) {
      expect(c.runs[0].marked).toBeGreaterThan(0)
      expect(c.runs[1].file).toEqual(c.runs[0].file) // sizes are the same each time, so worked out once
      expect(c.runs[0].file.long).toBeGreaterThan(0)
    }
    runAll(options) // nothing left to do
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(first)
    // Results of other code must not be mixed in.
    writeFileSync(out, JSON.stringify({ ...first, machine: { ...first.machine, code: 'other' } }))
    expect(() => runAll(options)).toThrow('other code')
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

  test('a run during which others were busy is thrown away, also when all is quiet at its end', async () => {
    const { whenQuiet } = await import('../bench/compare/quiet.ts')
    const loads = ['busy', null]
    let runs = 0
    expect(whenQuiet(() => ++runs, { busy: () => null, wait: () => {}, during: () => () => loads.shift()! })).toEqual({ value: 2, disturbed: 1 })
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
