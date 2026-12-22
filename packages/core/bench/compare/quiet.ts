/**
 * Timings taken while other programs are working are worth nothing. Every measurement waits for a
 * quiet machine, and is thrown away and taken again if the machine is busy when it ends.
 */
import { cpus, freemem } from 'node:os'

/** The share of the processor other programs may use, and the memory that must be free. */
const MOST_LOAD = 0.2
const LEAST_FREE = 3e9

export function judge({ load, free }: { load: number; free: number }): string | null {
  if (load > MOST_LOAD) return `the processor is ${Math.round(load * 100)}% busy`
  if (free < LEAST_FREE) return `only ${(free / 1e9).toFixed(1)} GB of memory is free`
  return null
}

const sleep = (ms: number) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) }

const read = () => cpus().reduce((sum, { times: t }) => ({ idle: sum.idle + t.idle, all: sum.all + t.idle + t.user + t.sys + t.irq + t.nice }), { idle: 0, all: 0 })

/** Watches the whole machine for two seconds. This process is asleep meanwhile. */
export function busy(): string | null {
  const a = read()
  sleep(2000)
  const b = read()
  return judge({ load: 1 - (b.idle - a.idle) / (b.all - a.all), free: freemem() })
}

/** A measurement keeps a few cores of its own busy at times, for collecting memory. More than this over a whole run means others worked too. */
const MOST_DURING = 0.35

/** Call before a measurement; the answer, called after it, tells whether others were busy during it. */
export function during(): () => string | null {
  const a = read()
  return () => {
    const b = read()
    const load = 1 - (b.idle - a.idle) / Math.max(1, b.all - a.all)
    return load > MOST_DURING ? `the processor was ${Math.round(load * 100)}% busy during the run` : null
  }
}

export interface Watch { busy: () => string | null; wait: (why: string) => void; during?: () => () => string | null }

export const watch = (log: (s: string) => void): Watch => {
  let last = 0
  return {
    busy,
    during,
    wait: (why) => {
      if (Date.now() - last > 600_000) log(`waiting: ${why}`)
      last = Date.now() - last > 600_000 ? Date.now() : last
      sleep(20_000)
    },
  }
}

export function whenQuiet<T>(run: () => T, { busy, wait, during }: Watch): { value: T; disturbed: number } {
  for (let disturbed = 0; ; disturbed++) {
    for (let why = busy(); why; why = busy()) wait(why)
    let value: T | undefined
    let error: unknown
    let failed = false
    const disturbance = during?.()
    try { value = run() } catch (e) { failed = true; error = e }
    if (disturbance?.() || busy()) continue
    if (failed) throw error
    return { value: value as T, disturbed }
  }
}
