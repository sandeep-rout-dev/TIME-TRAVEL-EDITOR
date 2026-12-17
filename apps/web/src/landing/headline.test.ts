import { describe, expect, test } from 'vitest'
import { type HeadlineState, nextDraft, START } from './headline.ts'

const run = (s: HeadlineState, n: number) => Array.from({ length: n }, () => (s = nextDraft(s, 'tick')).at)

describe('the headline', () => {
  test('goes back through its drafts once, returns, and stays', () => {
    expect(START.at).toBe(3)
    expect(run(START, 7)).toEqual([2, 1, 0, 3, 3, 3, 3])
    let s = START
    for (let i = 0; i < 4; i++) s = nextDraft(s, 'tick')
    expect(s.moving).toBe(false)
  })
  test('a visitor’s choice stops it for good', () => {
    const picked = nextDraft(nextDraft(START, 'tick'), { pick: 1 })
    expect(picked).toEqual({ at: 1, moving: false })
    expect(run(picked, 3)).toEqual([1, 1, 1])
  })
  test('choices outside the drafts land on the nearest', () => {
    expect(nextDraft(START, { pick: 9 }).at).toBe(3)
    expect(nextDraft(START, { pick: -1 }).at).toBe(0)
  })
})
