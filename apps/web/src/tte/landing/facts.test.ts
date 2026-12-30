import { timeSearch } from '@rootline/core'
import { expect, test } from 'vitest'
import { clock } from '../format.ts'
import { buildSample } from '../sample.ts'
import { firstFile } from '../editor/workspace.ts'
import { FIRST_FILE, FORK, LOST, MOMENTS, SAMPLE_ENDS } from './facts.ts'

const [hours, minutes] = SAMPLE_ENDS.split(':').map(Number) as [number, number]
const p = buildSample(new Date(2026, 0, 5, hours, minutes).getTime())
const time = (entry: number) => new Date(p.version(entry).createdAt).toTimeString().slice(0, 5)
const lines = (text: string) => text.replace(/\n$/, '').split('\n').length

test.each(MOMENTS)('the project at $at', ({ entry, at, files }) => {
  expect(time(entry)).toBe(at)
  expect(files.map(([path]) => { const f = p.find(path, entry); return [path, f === null ? null : lines(p.text(f, entry))] })).toEqual(files.map((f) => [...f]))
})

test('the last moment is live', () => {
  expect(MOMENTS.at(-1)).toMatchObject({ entry: p.head.id, live: true })
})

test('the method that was lost', () => {
  const file = p.find(LOST.file)!
  const at = p.entriesByVersion(file)
  expect(timeSearch(p.history(file), LOST.text).events.map((e) => [e.kind, time(at.get(e.version)!)])).toEqual([['appeared', LOST.came], ['disappeared', LOST.went]])
  expect(p.text(file, 2)).toContain(LOST.lines.join('\n'))
})

test('the branch', () => {
  const line = p.lines()[1]!
  expect([p.lineName(line), time(p.parent(line)!), time(6), time(7)]).toEqual([FORK.name, FORK.from, ...FORK.steps])
  expect(p.lineOf(7)).toBe(line)
  expect(clock(p.version(7).createdAt)).toMatch(/10[.:]36/)
})

test('the file shown before the editor is there is the one it opens with', () => {
  const file = firstFile(p)!
  expect([p.head.tree.get(file)!.path, p.text(file)]).toEqual([FIRST_FILE.path, `${FIRST_FILE.lines.join('\n')}\n`])
})
