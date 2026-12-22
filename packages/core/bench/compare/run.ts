/**
 * The whole comparison: npm run compare -w @rootline/core [-- --quick]
 * Every cell is measured 5 times, each in a fresh process, with the order of the methods shuffled
 * on every run. Results go to results.json, which BENCHMARKS.md and the website are made from.
 * A measurement waits for a quiet machine (quiet.ts), so the run can be left in the background.
 * A cell that is already in results.json is not measured again, so a long run can be resumed.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, release, totalmem } from 'node:os'
import { fileURLToPath } from 'node:url'
import type { MethodName } from './methods.ts'
import { watch, whenQuiet } from './quiet.ts'
import { agree, median, range, unsteady } from './stats.ts'

export interface Run { calibration: [before: number, after: number]; editUs: number; bytes: number; openMs: number; opened: number; openNewestMs: number; compareMs: number; compared: number; /** Letters a comparison marks as changed. */ marked: number; searchMs: number; file: { plain: number; packed: number; long: number }; answer: string }
export interface Cell { trace: string; size: number; versions: number; method: MethodName; runs: Run[]; repeated: number; disturbed: number; calculated?: { bytes: number; why: string }; over?: string }
export interface Results { machine: Record<string, string>; cells: Cell[] }

const METHOD_NAMES: MethodName[] = ['ours', 'copies', 'changes', 'changes100']
/** Above this, a cell is worked out rather than built. */
const MOST_MEMORY = 4e9
const PATIENCE = 240_000

const here = fileURLToPath(new URL('.', import.meta.url))
/**
 * Starts one measurement. Node would throw away code it has not used for a while, such as its own
 * TypeScript converter (4 MB), in the middle of a long build, and hide that much of a method's memory.
 */
export const MEASURE = ['--expose-gc', '--no-flush-bytecode', '--max-old-space-size=8000', '--no-warnings', `${here}measure.ts`]

export function runAll({ sizes, versions, traces, runs, out, log = console.log, busy }: { sizes: number[]; versions: number[]; traces: string[]; runs: number; out: string; log?: (s: string) => void; busy?: () => string | null }): Results {
  const watching = { ...watch(log), ...(busy && { busy, during: () => () => null }) }
  const results: Results = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) as Results : { machine: machine(), cells: [] }
  if (results.machine.code !== fingerprint()) throw new Error(`${out} was measured with other code: move it away and start again`)
  const steady = (cell: Cell): Run => {
    const first = cell.runs[0]
    const { value, disturbed } = whenQuiet(() => once(cell.method, cell.trace, cell.size, cell.versions, !first), watching)
    cell.disturbed += disturbed
    return first ? { ...value, file: first.file } : value // sizes are the same each time
  }
  const save = () => writeFileSync(out, `${JSON.stringify(results, null, 1)}\n`)
  for (const trace of traces) for (const size of sizes) for (const count of versions) {
    if (METHOD_NAMES.every((method) => results.cells.some((c) => c.trace === trace && c.size === size && c.versions === count && c.method === method))) continue
    const cells = Object.fromEntries(METHOD_NAMES.map((method) => [method, { trace, size, versions: count, method, runs: [] as Run[], repeated: 0, disturbed: 0 } as Cell]))
    // Full copies of a long history would not fit: they are worked out from a smaller one.
    const tooBig = estimateCopies(results, trace, size, count)
    if (tooBig > MOST_MEMORY) cells.copies!.calculated = { bytes: tooBig, why: `would need about ${(tooBig / 1e9).toFixed(0)} GB` }
    for (let r = 0; r < runs; r++) {
      for (const method of shuffle(METHOD_NAMES, r * 31 + size + count)) {
        const cell = cells[method]!
        if (cell.calculated || cell.over) continue
        try {
          cell.runs.push(steady(cell))
        } catch (e) {
          // Too slow is a result. Anything else is a fault, and must not end up in a table.
          if (!/ETIMEDOUT|SIGTERM/.test(String(e))) throw e
          cell.over = `over ${PATIENCE / 1000} s`
        }
      }
      log(`${trace} ${size} × ${count}: run ${r + 1} of ${runs}`)
    }
    // A run on a busy or racing machine is measured again, up to three rounds.
    for (const cell of Object.values(cells)) {
      for (let round = 0; round < 3; round++) {
        for (const i of unsteady(cell.runs.map((x) => x.calibration))) {
          cell.runs[i] = steady(cell)
          cell.repeated++
        }
      }
    }
    agree(Object.fromEntries(Object.values(cells).flatMap((c) => c.runs.map((x, i) => [`${c.method} run ${i + 1}`, x.answer]))))
    results.cells.push(...Object.values(cells))
    save()
  }
  return results
}

function once(method: MethodName, trace: string, size: number, versions: number, files: boolean): Run {
  const line = execFileSync(process.execPath, [...MEASURE, method, trace, String(size), String(versions), '7', ...(files ? ['files'] : [])], { encoding: 'utf8', timeout: PATIENCE, maxBuffer: 1e6 })
  return JSON.parse(line.trim().split('\n').at(-1)!) as Run
}

/** From the same trace with a tenth of the versions: copies grow in proportion to the text they hold. */
function estimateCopies(results: Results, trace: string, size: number, versions: number): number {
  const smaller = results.cells.find((c) => c.trace === trace && c.size === size && c.versions === versions / 10 && c.method === 'copies' && c.runs.length > 0)
  const perVersion = smaller ? median(smaller.runs.map((r) => r.bytes)) / smaller.versions : size
  return perVersion * versions
}

/** A different order on each run, the same on every machine. */
function shuffle<T>(xs: readonly T[], seed: number): T[] {
  const out = [...xs]
  let s = seed % 2147483647 || 1
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647
    const j = s % (i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Changes with any file that a result depends on. */
function fingerprint(): string {
  const hash = createHash('sha256')
  for (const dir of [here, fileURLToPath(new URL('../../src/', import.meta.url))]) {
    for (const f of (readdirSync(dir, { recursive: true }) as string[]).sort()) {
      if (/\.ts$|essay\.txt$/.test(f) && !/^(summary|report)\.ts$/.test(f)) hash.update(f).update(readFileSync(`${dir}${f}`))
    }
  }
  return hash.digest('hex').slice(0, 12)
}

function machine(): Record<string, string> {
  let commit = 'unknown'
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim() } catch { /* not in a checkout */ }
  return { processor: cpus()[0]!.model.trim(), cores: String(cpus().length), memory: `${Math.round(totalmem() / 1e9)} GB`, system: `Windows ${release()}`, node: process.version, date: new Date().toISOString().slice(0, 10), commit, code: fingerprint() }
}

/** Median and range of a value over a cell's runs. */
export const summary = (c: Cell, of: (r: Run) => number) => ({ median: median(c.runs.map(of)), range: range(c.runs.map(of)) })

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const quick = process.argv.includes('--quick')
  runAll({
    sizes: quick ? [10_000] : [10_000, 100_000, 1_000_000],
    versions: quick ? [100, 1000] : [100, 1000, 10_000],
    traces: ['essay', 'scattered'],
    runs: quick ? 2 : 5,
    out: `${here}${quick ? 'quick.json' : 'results.json'}`,
  })
}
