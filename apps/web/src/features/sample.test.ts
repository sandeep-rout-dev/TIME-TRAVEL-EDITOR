import { planMerge } from '@rootline/core'
import { expect, test } from 'vitest'
import { layoutMap } from '../map/layout.ts'
import { buildSample } from './sample.ts'

test('the sample shows every kind of history', () => {
  const now = Date.now()
  const h = buildSample(now)
  expect(h.size).toBeGreaterThanOrEqual(13)
  expect(h.lines().map((l) => h.lineName(l))).toEqual(['Main', 'Mara laughs', 'Shorter ending'])
  expect(Array.from({ length: h.size }, (_, i) => h.version(i).parents.length).filter((n) => n === 2)).toHaveLength(1)
  expect(layoutMap(h).rows).toBe(3)
  expect(h.text()).toBe('The tide came in without a sound. We watched it from the harbour wall, the two of us, with our shoes off.\n\n'
    + 'Nobody spoke for a long time. The boats turned on their ropes. Somewhere behind us a radio was playing. Then Mara laughed, and the whole evening came loose.\n\n'
    + '“You always do that,” she said. “You wait for it to be over before you look.”\n\nSo I looked.')
  for (let i = 1; i < h.size; i++) expect(h.version(i).createdAt).toBeGreaterThan(h.version(i - 1).createdAt)
  expect(h.head.createdAt).toBeLessThanOrEqual(now)
})

test('merging the other ending leaves the sentence both endings share alone', () => {
  const h = buildSample()
  const { conflicts } = planMerge(h, h.head.id, 10)
  expect(conflicts).toHaveLength(1)
  expect(conflicts[0]).toMatchObject({ base: '', theirs: '\n\nWe went home barefoot.' })
  expect(h.text(h.merge(h.head.id, 10, ['both']).id).split('Then Mara laughed')).toHaveLength(2)
})
