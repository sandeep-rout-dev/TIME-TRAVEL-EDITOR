import { Project } from '@rootline/core'
import { expect, test } from 'vitest'
import { timeHits } from './useTimeSearch.ts'

const make = () => new Project([['a.js', 'start\n'], ['b.js', '']], { now: () => 0 })
const say = (p: Project, q = 'needle') => timeHits(p, q, true).map((h) => [h.kind, h.entry, p.version(h.entry).kind])
const put = (p: Project, file: number, from: number, to: number, text: string) => { p.edit(file, [{ from, to, text }]); p.seal() }

test('a restore brings a text back, and deleting its file takes it away', () => {
  const p = make()
  put(p, 0, 0, 0, 'needle ')
  put(p, 0, 0, 7, '')
  p.restore(1)
  p.remove([0])
  p.restore(1, [0])
  expect(say(p)).toEqual([['appeared', 5, 'restore'], ['disappeared', 4, 'delete'], ['appeared', 3, 'restore'], ['disappeared', 2, 'edit'], ['appeared', 1, 'edit']])
})

test('what branches do is told where it happened', () => {
  const p = make()
  put(p, 0, 0, 0, 'needle ')
  p.checkout(0)
  put(p, 0, 0, 0, 'other ')
  p.merge(p.planMerge(1), new Map([[0, { text: ['theirs' as const] }]]))
  expect(say(p)).toEqual([['appeared', 3, 'merge'], ['appeared', 1, 'edit']])
})

test('a place that can be selected, and the words around it', () => {
  const p = make()
  put(p, 0, 6, 6, 'here is a needle now')
  put(p, 0, 16, 23, '')
  p.restore(1)
  const [back, went, came] = timeHits(p, 'needle', true)
  for (const h of [back!, came!]) expect(p.text(0, h.entry).slice(h.place!.from, h.place!.to)).toBe('needle')
  expect(went!.words!.join('')).toContain('needle')
  expect(p.text(0, went!.entry).length).toBeGreaterThanOrEqual(went!.place!.from)
})
