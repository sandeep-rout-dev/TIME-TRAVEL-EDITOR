import { describe, expect, test } from 'vitest'
import { KEYS, type Keys, keysFor, matches } from './commands.ts'

const press = (key: string, code: string, mods = '') => ({
  key, code, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m'),
})

const DOWN = { pc: 'Alt ArrowDown', mac: 'Ctrl N' }

describe('shortcuts', () => {
  test.each(['pc', 'mac'] as const)('no two actions share keys (%s)', (which) => {
    const all = Object.values(KEYS).map((k: Keys) => k[which])
    expect(new Set(all).size).toBe(all.length)
  })

  test('match with exactly their modifiers', () => {
    expect(matches(press('z', 'KeyZ', 'c'), KEYS.undo, false)).toBe(true)
    expect(matches(press('Z', 'KeyZ', 'cs'), KEYS.undo, false)).toBe(false)
    expect(matches(press('Z', 'KeyZ', 'cs'), KEYS.redo, false)).toBe(true)
    expect(matches(press('z', 'KeyZ', 'm'), KEYS.undo, true)).toBe(true)
    expect(matches(press('z', 'KeyZ', 'c'), KEYS.undo, true)).toBe(false)
    expect(matches(press('k', 'KeyK', 'c'), KEYS.finder, false)).toBe(true)
    expect(matches(press(',', 'Comma', 'a'), KEYS.back, false)).toBe(true)
  })

  test('arrow keys are written as arrows', () => {
    expect(keysFor({ pc: 'Alt ArrowDown', mac: 'Ctrl N' }, false)).toBe('Alt ↓')
    expect(matches(press('ArrowDown', 'ArrowDown', 'a'), DOWN, false)).toBe(true)
    expect(matches(press('ArrowDown', 'ArrowDown'), DOWN, false)).toBe(false)
  })

  test('work on other layouts', () => {
    expect(matches(press('ya', 'KeyZ', 'c'), KEYS.undo, false)).toBe(true)
    expect(matches(press('य', 'KeyZ', 'c'), KEYS.undo, false)).toBe(true)
    // On a French keyboard the key in Z's place types W, and must not undo.
    expect(matches(press('w', 'KeyZ', 'c'), KEYS.undo, false)).toBe(false)
    expect(matches(press('z', 'KeyW', 'c'), KEYS.undo, false)).toBe(true)
  })
})
