// Every colour pair the interface uses for text or lines must be readable in both themes.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

function theme(name: string): Record<string, string> {
  const block = css.split(`[data-theme='${name}'] {`)[1]?.split('}')[0]
  if (!block) throw new Error(`no ${name} theme`)
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]))
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** What the browser makes of `color-mix(in srgb, a percent%, b)`. */
const mix = (a: string, b: string, percent: number) => `#${[1, 3, 5].map((i) => {
  const [x, y] = [a, b].map((hex) => parseInt(hex.slice(i, i + 2), 16)) as [number, number]
  return Math.round((x * percent + y * (100 - percent)) / 100).toString(16).padStart(2, '0')
}).join('')}`
const AGES = [...css.matchAll(/\.age-(\d) \{ color: color-mix\(in srgb, var\(--age\) (\d+)%, var\(--ink\)\); \}/g)].map((m) => Number(m[2]))

test('word ages have five steps, from the line colour towards plain ink', () => {
  expect(AGES).toHaveLength(5)
  expect(AGES[0]).toBe(100)
  expect([...AGES].sort((a, b) => b - a)).toEqual(AGES)
  expect(AGES[4]).toBeGreaterThan(0)
})

const LINES = [1, 2, 3, 4, 5, 6].map((n) => `line-${n}`)

describe.each(['light', 'dark'])('%s theme', (name) => {
  const t = theme(name)
  test.each(['ink', 'soft', ...LINES].flatMap((c) => ['bg', 'sheet'].map((on) => [c, on] as const)))('%s on %s', (c, on) => {
    expect(contrast(t[c]!, t[on]!)).toBeGreaterThanOrEqual(4.5)
  })
  test.each([['on', 'line-1'], ['ink', 'add'], ['ink', 'del'], ['ink', 'find']])('%s on %s', (c, on) => {
    expect(contrast(t[c]!, t[on]!)).toBeGreaterThanOrEqual(4.5)
  })
  test.each(LINES)('words in %s stay readable at every age', (line) => {
    for (const percent of AGES) expect(contrast(mix(t[line]!, t['ink']!, percent), t['sheet']!)).toBeGreaterThanOrEqual(4.5)
  })
  test('control borders stand out', () => {
    for (const on of ['bg', 'sheet']) expect(contrast(t['control']!, t[on]!)).toBeGreaterThanOrEqual(3)
  })
})
