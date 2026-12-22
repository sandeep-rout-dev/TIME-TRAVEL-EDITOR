import { History } from '@rootline/core'

/** 1 MB and 7,600 versions on about 200 lines. */
export function bigHistory(): History {
  let t = Date.now() - 7600 * 5000
  const words = 'the quick brown fox jumps over a lazy dog and then it rests under the old oak tree\n'
  const h = new History(words.repeat(Math.ceil(1_000_000 / words.length)).slice(0, 1_000_000), { now: () => (t += 60) })
  let seed = 7
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  let at = 500_000
  while (h.size < 7600) {
    for (const c of 'some more words ') h.insert(at++, c)
    if (random(12) === 0) at = random(h.head.rope.length)
    if (random(13) === 0) h.checkout(random(h.size))
    at = Math.min(at, h.head.rope.length)
  }
  return h
}
