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

const LINES = [1, 2, 3, 4, 5, 6].map((n) => `line-${n}`)

describe.each(['light', 'dark'])('%s theme', (name) => {
  const t = theme(name)
  test.each(['ink', 'soft', ...LINES].flatMap((c) => ['bg', 'sheet'].map((on) => [c, on] as const)))('%s on %s', (c, on) => {
    expect(contrast(t[c]!, t[on]!)).toBeGreaterThanOrEqual(4.5)
  })
  test.each([['on', 'line-1'], ['ink', 'add'], ['ink', 'del']])('%s on %s', (c, on) => {
    expect(contrast(t[c]!, t[on]!)).toBeGreaterThanOrEqual(4.5)
  })
  test('control borders stand out', () => {
    for (const on of ['bg', 'sheet']) expect(contrast(t['control']!, t[on]!)).toBeGreaterThanOrEqual(3)
  })
})
