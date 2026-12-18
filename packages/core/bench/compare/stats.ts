/** Summaries of repeated measurements, and the checks that make a run trustworthy. */
export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export const range = (xs: readonly number[]): [number, number] => [Math.min(...xs), Math.max(...xs)]

/** Runs whose fixed small task took more than 25% longer or shorter than usual: the machine was busy, or racing. */
export const unsteady = (calibrations: readonly number[]): number[] => {
  const m = median(calibrations)
  return calibrations.flatMap((c, i) => (Math.abs(c - m) > m * 0.25 ? [i] : []))
}

/** What every method must agree on for one cell. Throws, naming who differs. */
export function agree(answers: Record<string, string>): void {
  const byAnswer = new Map<string, string[]>()
  for (const [method, answer] of Object.entries(answers)) byAnswer.set(answer, [...(byAnswer.get(answer) ?? []), method])
  if (byAnswer.size > 1) throw new Error(`the methods disagree: ${[...byAnswer.values()].map((m) => m.join(', ')).join(' / ')}`)
}
