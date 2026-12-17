import { History } from '@rootline/core'
import { expect, test, vi } from 'vitest'
import { MemorySession } from './memory.ts'

test('a session in memory is ready at once, and tells its listeners about every change', () => {
  const h = new History('a')
  const s = new MemorySession(h)
  expect([s.history, s.getView().phase, s.getView().revision]).toEqual([h, 'ready', 0])
  const heard = vi.fn()
  const stop = s.subscribe(heard)
  const before = s.getView()
  s.changed()
  expect([heard.mock.calls.length, s.getView().revision, s.getView() === before]).toEqual([1, 1, false])
  expect(s.getView()).toBe(s.getView()) // React needs the same object until something changes
  stop()
  s.changed()
  expect(heard).toHaveBeenCalledTimes(1)
})
