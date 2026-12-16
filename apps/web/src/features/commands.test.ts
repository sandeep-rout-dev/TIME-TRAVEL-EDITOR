import { describe, expect, test } from 'vitest'
import { KEYS, type Keys, keysFor, matches } from './commands.ts'
import { parseSettings } from './settings.ts'

const press = (key: string, code: string, mods = '') => ({
  key, code, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m'),
})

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
    expect(matches(press('k', 'KeyK', 'c'), KEYS.palette, false)).toBe(true)
    expect(matches(press(',', 'Comma', 'a'), KEYS.back, false)).toBe(true)
  })

  test('arrow keys are written as arrows', () => {
    expect(keysFor(KEYS.next, false)).toBe('Alt ↓')
    expect(matches(press('ArrowDown', 'ArrowDown', 'a'), KEYS.next, false)).toBe(true)
    expect(matches(press('ArrowDown', 'ArrowDown'), KEYS.next, false)).toBe(false)
  })

  test('work on other layouts', () => {
    expect(matches(press('ya', 'KeyZ', 'c'), KEYS.undo, false)).toBe(true)
    expect(matches(press('य', 'KeyZ', 'c'), KEYS.undo, false)).toBe(true)
    // On a French keyboard the key in Z's place types W, and must not undo.
    expect(matches(press('w', 'KeyZ', 'c'), KEYS.undo, false)).toBe(false)
    expect(matches(press('z', 'KeyW', 'c'), KEYS.undo, false)).toBe(true)
  })
})

describe('settings', () => {
  test('damaged or out-of-range values fall back to the defaults', () => {
    const d = { textSize: 19, pause: 1, mapHeight: 200, mapOpen: null, ages: false }
    for (const raw of [null, '', '{', 'null', '7', '{"textSize":99,"pause":"x","mapHeight":-1,"mapOpen":3,"ages":1}']) expect(parseSettings(raw)).toEqual(d)
    expect(parseSettings('{"textSize":16,"mapOpen":false,"ages":true}')).toEqual({ ...d, textSize: 16, mapOpen: false, ages: true })
  })
})
