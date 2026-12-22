/** Summaries of repeated measurements, and the checks that make a run trustworthy. */
import type { Trace } from './traces.ts'

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export const range = (xs: readonly number[]): [number, number] => [Math.min(...xs), Math.max(...xs)]

/** Runs whose fixed small task, before or after, took more than 25% longer or shorter than usual: the machine was busy, or racing. */
export const unsteady = (calibrations: readonly (readonly number[])[]): number[] => {
  const m = median(calibrations.flat())
  return calibrations.flatMap((cs, i) => (cs.some((c) => Math.abs(c - m) > m * 0.25) ? [i] : []))
}

/** What every method must agree on for one cell. Throws, naming who differs. */
export function agree(answers: Record<string, string>): void {
  const byAnswer = new Map<string, string[]>()
  for (const [method, answer] of Object.entries(answers)) byAnswer.set(answer, [...(byAnswer.get(answer) ?? []), method])
  if (byAnswer.size > 1) throw new Error(`the methods disagree: ${[...byAnswer.values()].map((m) => m.join(', ')).join(' / ')}`)
}

/** The least a method must hold for a trace, in letters. Fewer bytes than that is a faulty reading. */
export function letters(method: string, t: Pick<Trace, 'start' | 'steps'>): number {
  const lengths = [t.start.length]
  for (const { parent, change: c } of t.steps) lengths.push(lengths[parent]! - (c.to - c.from) + c.text.length)
  if (method === 'copies') return lengths.reduce((a, b) => a + b, 0)
  if (method === 'ours') return t.start.length
  return t.start.length + lengths.at(-1)! // the first text, and the newest kept ready
}
