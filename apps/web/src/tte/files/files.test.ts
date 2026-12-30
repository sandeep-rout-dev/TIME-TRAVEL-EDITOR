import { describe, expect, test } from 'vitest'
import { chosen, MOST_BYTES } from './intake.ts'
import { type Row, rows } from './tree.ts'
import { zip } from './zip.ts'

const files = (...paths: string[]) => paths.map((path, file) => ({ path, file, version: 0 }))
const draw = (r: Row[]) => r.map((x) => `${'  '.repeat(x.depth)}${x.name}${x.kind === 'folder' ? (x.open ? '/' : '/…') : ''}`)

describe('the tree', () => {
  const all = files('readme.md', 'src/main.js', 'src/lib/b.js', 'src/lib/a.js', 'src/Zoo.js', 'assets/x.css', 'file10.js', 'file2.js')
  test('folders come first, names in natural order', () => {
    expect(draw(rows(all, new Set()))).toEqual(['assets/', '  x.css', 'src/', '  lib/', '    a.js', '    b.js', '  main.js', '  Zoo.js', 'file2.js', 'file10.js', 'readme.md'])
  })
  test('a closed folder hides what is in it', () => {
    expect(draw(rows(all, new Set(['src/lib', 'assets'])))).toEqual(['assets/…', 'src/', '  lib/…', '  main.js', '  Zoo.js', 'file2.js', 'file10.js', 'readme.md'])
    expect(rows(all, new Set(['src'])).filter((r) => r.path.startsWith('src/'))).toEqual([])
  })
  test('rows know their path, file and place among their neighbours', () => {
    expect(rows(files('a/b.js', 'a/c.js'), new Set())).toMatchObject([
      { kind: 'folder', path: 'a', place: 1, of: 1 }, { kind: 'file', path: 'a/b.js', file: 0, place: 1, of: 2 }, { kind: 'file', path: 'a/c.js', file: 1, place: 2, of: 2 },
    ])
  })
})

describe('taking files in', () => {
  const f = (path: string, size = 1) => ({ path, size })
  test('a chosen folder gives the project its name, and its paths start inside it', () => {
    expect(chosen([f('site/index.html'), f('site/js/app.js')])).toEqual({ title: 'site', take: [{ path: 'index.html', size: 1 }, { path: 'js/app.js', size: 1 }], left: [] })
  })
  test('single files keep their names', () => {
    expect(chosen([f('a.js')])).toMatchObject({ title: 'a', take: [{ path: 'a.js' }] })
    expect(chosen([f('a.js'), f('b.js')])).toMatchObject({ title: 'Imported files', take: [{ path: 'a.js' }, { path: 'b.js' }] })
  })
  test('installed packages, version control and very large files are left out and named', () => {
    const r = chosen([f('p/a.js'), f('p/node_modules/x/i.js'), f('p/.git/HEAD'), f('p/big.csv', MOST_BYTES + 1)])
    expect(r.take.map((x) => x.path)).toEqual(['a.js'])
    expect(r.left).toEqual(['node_modules', '.git', 'big.csv'])
  })
})

test('a zip file holds every file, byte for byte', async () => {
  const data = zip([['src/a.js', 'let a = 1\n'], ['café.txt', 'é'.repeat(1000)], ['empty.txt', '']], new Date(2026, 0, 2, 3, 4, 6))
  const view = new DataView(data.buffer)
  const end = data.length - 22
  expect(view.getUint32(end, true)).toBe(0x06054b50)
  let at = view.getUint32(end + 16, true)
  const found: Record<string, string> = {}
  for (let i = 0; i < view.getUint16(end + 10, true); i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50)
    const size = view.getUint32(at + 24, true)
    const nameLength = view.getUint16(at + 28, true)
    const start = view.getUint32(at + 42, true)
    expect(view.getUint32(start, true)).toBe(0x04034b50)
    const body = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
    found[new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength))] = new TextDecoder().decode(data.subarray(body, body + size))
    if (i === 0) expect(view.getUint32(at + 16, true)).toBe(0xc7ef955e) // CRC-32 of the first file, from another program
    at += 46 + nameLength
  }
  expect(found).toEqual({ 'src/a.js': 'let a = 1\n', 'café.txt': 'é'.repeat(1000), 'empty.txt': '' })
})
