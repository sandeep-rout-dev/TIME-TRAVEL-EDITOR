// Every pair of colours the editor uses for text must be readable in both themes.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { THEMES } from './theme.ts'

const css = readFileSync(new URL('./tte.css', import.meta.url), 'utf8')
const block = (start: string) => Object.fromEntries([...css.split(`${start} {`)[1]!.split('}')[0]!.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]))
const theme = (name: string) => (name === 'light' ? block("[data-theme='light']") : { ...block("[data-theme]:where(:not([data-theme='light']))"), ...(name !== 'dark' && block(`[data-theme='${name}']`)) })
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}
const CODE = ['s-key', 's-str', 's-num', 's-fn', 's-com']

describe.each(THEMES.map(([k]) => k))('%s', (name) => {
  const t = theme(name)
  test.each([
    ...['ink', 'soft', 'mute'].flatMap((c) => ['bg', 'bg2', 'up', 'act'].map((on) => [c, on] as const)),
    ...CODE.flatMap((c) => ['bg2', 'act'].map((on) => [c, on] as const)),
    ['violet', 'bg2'], ['violet', 'bg'], ['time', 'bg'], ['time', 'timeb'], ['soft', 'timeb'], ['time', 'act'], ['snap', 'bg2'], ['snap', 'act'], ['add', 'bg2'], ['add', 'bg'], ['add', 'act'], ['del', 'bg2'], ['del', 'bg'], ['soft', 'delb'], ['ink', 'addm'], ['ink', 'delm'],
    ...CODE.flatMap((c) => ['addb', 'pick', 'match'].map((on) => [c, on] as const)), ['mute', 'addb'], ['bg2', 'time'], ['del', 'up'], ['del', 'act'], ['ink', 'delb'], ['ink', 'match'], ['ink', 'pick'], ['time', 'bg2'],
    ...[0, 1, 2, 3, 4].flatMap((n) => ['ink', ...CODE].map((c) => [c, `age-${n}`] as const)), ...[1, 2, 3, 4].flatMap((n) => ['ink', ...CODE].map((c) => [c, `heat-${n}`] as const)),
  ] as const)('%s on %s', (c, on) => {
    expect(contrast(t[c]!, t[on]!)).toBeGreaterThanOrEqual(4.5)
  })
  test('white on buttons', () => {
    for (const on of ['btn', 'btn2', 'stop']) expect(contrast('#ffffff', t[on]!)).toBeGreaterThanOrEqual(4.5)
  })
  // Which of the two it is is always written as well, so their hue does not have to tell it.
  test('now and the past stand out from the background, and are not the same', () => {
    const [now, past] = [t['track']!, t['time']!]
    expect(now).not.toBe(past)
    for (const c of [now, past]) for (const on of ['bg', 'bg2']) expect(contrast(c, t[on]!)).toBeGreaterThanOrEqual(3)
  })
  test('marks of the charts', () => {
    for (const n of [1, 2, 3, 4]) expect(contrast(t[`chart-${n}`]!, t['bg2']!)).toBeGreaterThanOrEqual(3)
  })
  test('edges of controls stand out', () => {
    for (const on of ['bg', 'bg2', 'up']) expect(contrast(t['ctl']!, t[on]!)).toBeGreaterThanOrEqual(3)
  })
})
