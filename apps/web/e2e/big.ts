import { readFileSync } from 'node:fs'
import { History } from '@rootline/core'

/** 1 MB and 7,600 versions, on about 200 lines when `text` is left out. */
export function bigHistory(text = 'the quick brown fox jumps over a lazy dog and then it rests under the old oak tree\n', additions: readonly string[] = ['some more words ']): History {
  let t = Date.now() - 7600 * 5000
  const h = new History(text.repeat(Math.ceil(1_000_000 / text.length)).slice(0, 1_000_000), { now: () => (t += 60) })
  let seed = 7
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  let at = 500_000
  let next = 0
  while (h.size < 7600) {
    for (const c of additions[next++ % additions.length]!) h.insert(at++, c)
    if (random(12) === 0) at = random(h.head.rope.length)
    if (random(13) === 0) h.checkout(random(h.size))
    at = Math.min(at, h.head.rope.length)
  }
  return h
}

/** The same, written with the text of the comparison: real prose, repeated only every 38 KB. */
export function bigEssay(): History {
  const essay = readFileSync(new URL('../../../packages/core/bench/compare/essay.txt', import.meta.url), 'utf8')
  const words = essay.split(/\s+/).filter(Boolean)
  const phrases = Array.from({ length: Math.floor(words.length / 3) }, (_, i) => `${words.slice(i * 3, i * 3 + 3).join(' ')} `)
  return bigHistory(essay, phrases)
}
