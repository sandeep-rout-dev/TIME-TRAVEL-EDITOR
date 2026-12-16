/** The document a new visitor finds: short, with a branch, an experiment and a merge. */
import { History, planMerge } from '@rootline/core'

export const SAMPLE_TITLE = 'Harbour, late'

export function buildSample(now = Date.now()): History {
  let step = 0
  const h = new History('', { now: () => now - (60 - 4 * step) * 60_000 })
  const write = (text: string) => {
    step++
    return h.insert(h.head.rope.length, text).id
  }
  write('The tide came in slowly.')
  write(' We watched it from the harbour wall, the two of us, with our shoes off.')
  const silence = write('\n\nNobody spoke for a long time.')
  write(' The boats turned on their ropes.')
  h.checkout(silence)
  const laugh = write(' Then Mara laughed, and the whole evening came loose.')
  const mara = write('\n\n“You always do that,” she said. “You wait for it to be over before you look.”')
  h.checkout(4)
  step++
  h.replace(17, 23, 'without a sound')
  const radio = write(' Somewhere behind us a radio was playing.')
  h.checkout(laugh)
  const shorter = write('\n\nWe went home.')
  step++
  h.insert(h.head.rope.length - 1, ' barefoot')
  step++
  h.merge(radio, mara, planMerge(h, radio, mara).conflicts.map(() => 'both' as const))
  const last = write('\n\nSo I looked.')
  h.nameLine(laugh, 'Mara laughs')
  h.nameLine(shorter, 'Shorter ending')
  h.bookmark(radio, 'Before the merge')
  h.checkout(last)
  return h
}
