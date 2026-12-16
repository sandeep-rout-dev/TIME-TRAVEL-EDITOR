import { History } from '@rootline/core'
import { expect, test } from 'vitest'
import { describeVersion } from './describe.ts'

test('versions are described by what was done', () => {
  let t = 0
  const h = new History('the tide came in slowly', { now: () => (t += 5000) })
  const said = () => describeVersion(h, h.head.id)
  expect(said()).toBe('Start of the document')
  h.insert(23, '.')
  expect(said()).toBe('Wrote “.”')
  h.insert(24, ' We watched it from the harbour wall, the two of us')
  expect(said()).toBe('Wrote “We watched it from the harbour…”')
  h.delete(0, 4)
  expect(said()).toBe('Deleted “the”')
  h.replace(0, 4, 'Water')
  expect(said()).toBe('Replaced “tide” with “Water”')
  h.insert(0, '\n')
  expect(said()).toBe('Added space')
  h.delete(0, 1)
  expect(said()).toBe('Removed space')
  h.apply([{ from: 0, to: 1, text: 'w' }, { from: 6, to: 7, text: 'C' }, { from: 11, to: 11, text: '!' }])
  expect(said()).toBe('Changed 3 places')
  const main = h.head.id
  h.checkout(1)
  h.insert(17, 'X ') // away from Main's changes, so the merge has no conflict
  h.nameLine(h.head.id, 'Mara laughs')
  h.merge(main, h.head.id)
  expect(said()).toBe('Merged Mara laughs into Main')
})
