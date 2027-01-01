import { expect, test } from 'vitest'
import { Project } from '@rootline/core'
import { MOST_MATCHES, searchFiles } from './files/search.ts'
import { buildSample } from './sample.ts'
import { parseSettings } from './settings.ts'
import { themeFrom } from './theme.ts'
import { firstFile } from './editor/workspace.ts'

test('search finds every place, grouped by file, with its line', () => {
  const p = new Project([['b.js', 'let Jobs = 1\n\n  jobs(jobs)'], ['a.js', 'nothing'], ['c.md', 'jobs']])
  const r = searchFiles(p, 'jobs', false)
  expect(r.total).toBe(4)
  expect(r.files.map((f) => [f.path, f.lines.map((l) => [l.line, l.text, l.at])])).toEqual([
    ['b.js', [[1, 'let Jobs = 1', [4]], [3, 'jobs(jobs)', [0, 5]]]], ['c.md', [[1, 'jobs', [0]]]],
  ])
  expect(r.files[0]!.lines[1]!.from).toBe(16) // the first match, in the whole file
  expect(searchFiles(p, 'Jobs', true).total).toBe(1)
  expect(searchFiles(p, '', false)).toEqual({ files: [], total: 0, more: false })
})

test('a search with very many matches stops and says so', () => {
  const p = new Project([['a.txt', 'x\n'.repeat(MOST_MATCHES + 50)]])
  expect(searchFiles(p, 'x', false)).toMatchObject({ total: MOST_MATCHES, more: true })
})

test('a long line is shown around its first match', () => {
  const p = new Project([['a.txt', `${'a'.repeat(500)}needle${'b'.repeat(500)}`]])
  const [line] = searchFiles(p, 'needle', false).files[0]!.lines
  expect(line!.text.length).toBeLessThan(260)
  expect(line!.text.slice(line!.at[0], line!.at[0]! + 6)).toBe('needle')
})

test('the sample is the one in the approved pictures, recorded step by step', () => {
  const p = buildSample(Date.UTC(2026, 0, 1, 12))
  expect([p.size, p.lines().length]).toEqual([12, 2])
  expect(p.files().map((f) => f.path)).toEqual(['README.md', 'src/index.js', 'src/queue.js'])
  expect(p.text(p.find('src/queue.js')!)).toContain('.shift()?.item')
  expect(p.files(0).map((f) => f.path)).toEqual(['src/queue.js'])
  const times = Array.from({ length: p.size }, (_, id) => p.version(id).createdAt)
  expect(times).toEqual([...times].sort((a, b) => a - b))
  expect(times.at(-1)).toBeLessThanOrEqual(Date.UTC(2026, 0, 1, 12))
  expect(p.lineName(p.lines()[1]!)).toBe('heap')
})

test('settings that are missing or wrong fall back one by one', () => {
  expect(parseSettings(null)).toMatchObject({ codeSize: 14, wrap: false, sideOpen: null })
  expect(parseSettings('{"codeSize":99,"wrap":true,"side":300}')).toMatchObject({ codeSize: 14, wrap: true, side: 300 })
  expect(parseSettings('nonsense')).toEqual(parseSettings(null))
})

test('dark unless something else was chosen', () => {
  expect([null, 'light', 'dark', 'system', 'x'].map((t) => [themeFrom(t, true), themeFrom(t, false)])).toEqual([['dark', 'dark'], ['light', 'light'], ['dark', 'dark'], ['dark', 'light'], ['dark', 'dark']])
})

test('the page is drawn in the right theme from the start', async () => {
  const { readFileSync } = await import('node:fs')
  const { THEMES } = await import('./theme.ts')
  for (const page of ['app.html', 'index.html']) {
    const names = /\/\^\(([a-z|]+)\)\$\//.exec(readFileSync(new URL(`../../${page}`, import.meta.url), 'utf8'))![1]!.split('|')
    expect([...names, 'dark'].sort(), page).toEqual(THEMES.map(([k]) => k).sort())
  }
  expect([themeFrom('ocean', false), themeFrom('nonsense', true)]).toEqual(['ocean', 'dark'])
})

test('a project opens with the file most likely to matter', () => {
  const pick = (...paths: string[]) => { const p = new Project(paths.map((x) => [x, ''])); const f = firstFile(p); return f === null ? null : p.files().find((x) => x.file === f)!.path }
  expect(pick('README.md', 'src/index.js', 'src/a.js')).toBe('src/index.js')
  expect(pick('b.css', 'a.css')).toBe('a.css')
  expect(pick()).toBe(null)
})

test('marks: added lines, and removed lines before the place they were', async () => {
  const { marksOf } = await import('./editor/marks.ts')
  const p = new Project([['a.js', 'one\ntwo\nthree']], { now: () => 0 })
  p.edit(0, [{ from: 4, to: 7, text: 'TWO\nand' }])
  expect(marksOf(p, 0, 0, 1)).toEqual({ added: [[1, 3]], removed: [{ before: 1, text: ['two'] }], plus: 2, minus: 1 })
  expect(marksOf(p, 0, 1, 0)).toMatchObject({ plus: 1, minus: 2 })
  p.create('new.js', 'x\ny')
  expect(marksOf(p, 1, 1, 2)).toEqual({ added: [[0, 2]], removed: [], plus: 2, minus: 0 })
  p.remove([1])
  expect(marksOf(p, 1, 2, 3)).toEqual({ added: [], removed: [], plus: 0, minus: 2 })
})
