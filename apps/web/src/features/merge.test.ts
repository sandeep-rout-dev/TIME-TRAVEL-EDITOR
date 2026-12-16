import { History, mergePieces, planMerge, type Resolution } from '@rootline/core'
import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { play, scenario } from '../../../../packages/core/test/scenario.ts'
import { mergeable, mergeBlocks } from './merge.ts'
import { buildSample } from './sample.ts'

describe('which branches can be merged', () => {
  test('those with something new, newest first', () => {
    const h = buildSample()
    expect(mergeable(h, h.head.id)).toEqual([{ line: 9, version: 10 }]) // Mara laughs is merged already
    expect(mergeable(h, 8)).toEqual([{ line: 9, version: 10 }, { line: 5, version: 6 }])
    expect(mergeable(h, 10).map((m) => m.version)).toEqual([12, 6])
    expect(mergeable(new History('a'), 0)).toEqual([])
  })
  test('never the branch one is on, and always ones the engine accepts', () => {
    const frac = fc.double({ min: 0, max: 0.9999, noNaN: true })
    fc.assert(fc.property(scenario.map((s) => play(s)), frac, (h, x) => {
      const ours = Math.floor(x * h.size)
      const found = mergeable(h, ours)
      for (const l of h.lines()) {
        const tip = Array.from({ length: h.size }, (_, i) => i).findLast((v) => h.lineOf(v) === l)!
        expect(found.some((m) => m.line === l && m.version === tip)).toBe(l !== h.lineOf(ours) && !h.contains(ours, tip))
      }
      expect(found.map((m) => m.version)).toEqual(found.map((m) => m.version).sort((a, b) => b - a))
    }), { numRuns: 300 })
  })
})

describe('what the merge screen shows', () => {
  test('the sample: the text before the conflict, then the conflict', () => {
    const h = buildSample()
    const blocks = mergeBlocks(h, planMerge(h, 12, 10))
    expect(blocks.map((b) => b.kind)).toEqual(['row', 'row', 'row', 'conflict'])
  })
  test('what the other branch removes and adds is marked', () => {
    const h = new History('the cat sat\nend', { now: () => 0 })
    h.insert(0, 'Once ')
    h.checkout(0)
    h.replace(4, 7, 'dog')
    const [first] = mergeBlocks(h, planMerge(h, 1, 2))
    expect(first).toEqual({ kind: 'row', change: 0, cells: [[{ kind: 'same', text: 'Once the ' }, { kind: 'del', text: 'cat', change: 0 }, { kind: 'add', text: 'dog', change: 0 }, { kind: 'same', text: ' sat\n' }]] })
  })
  test('opened up and settled, it spells the merge', () => {
    const frac = fc.double({ min: 0, max: 0.9999, noNaN: true })
    fc.assert(fc.property(scenario.map((s) => play(s)), frac, frac, fc.constantFrom<Resolution>('ours', 'theirs', 'both'), (h, x, y, how) => {
      const [a, b] = [Math.floor(x * h.size), Math.floor(y * h.size)]
      if (h.contains(a, b)) return
      const plan = planMerge(h, a, b)
      const pieces = mergePieces(h, plan, plan.conflicts.map(() => how))
      const ours = h.text(a)
      const spelled = mergeBlocks(h, plan).map((blk) => {
        if (blk.kind === 'fold') return ours.slice(blk.from, blk.to)
        if (blk.kind === 'conflict') return pieces.find((p) => p.conflict === blk.index)!.text
        return blk.cells[0]!.map((p) => (p.kind === 'gap' ? ours.slice(p.from, p.to) : p.kind === 'del' ? '' : p.text)).join('')
      }).join('')
      expect(spelled).toBe(pieces.map((p) => p.text).join(''))
    }), { numRuns: 400 })
  })
})
