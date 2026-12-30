import { describe, expect, test } from 'vitest'
import { answer, outdated, replaces } from './answer.ts'
import { addressOf, fileOf } from './pages.ts'

const FILES = new Set(['/index.html', '/app.html', '/404.html', '/docs/index.html', '/assets/app-1.js', '/icon.svg'])
const ask = (path: string, { method = 'GET', page = false, origin = 'http://site' } = {}) => answer({ method, url: `${origin}${path}`, page }, 'http://site', FILES)

describe('how each request is answered', () => {
  test('built files come from the store', () => {
    expect(ask('/assets/app-1.js')).toEqual({ from: 'store', file: '/assets/app-1.js' })
    expect(ask('/icon.svg')).toEqual({ from: 'store', file: '/icon.svg' })
  })
  test('pages try the network first, and have a stored page to fall back on', () => {
    expect(ask('/', { page: true })).toEqual({ from: 'network', file: '/index.html' })
    expect(ask('/docs/', { page: true })).toEqual({ from: 'network', file: '/docs/index.html' })
    expect(ask('/docs', { page: true })).toEqual({ from: 'network', file: '/docs/index.html' })
    for (const p of ['/app', '/app/some-id', '/under-the-hood?doc=1']) expect(ask(p, { page: true })).toEqual({ from: 'network', file: '/app.html' })
    expect(ask('/nowhere', { page: true })).toEqual({ from: 'network', file: '/404.html' })
    expect(ask('/apple', { page: true })).toEqual({ from: 'network', file: '/404.html' })
  })
  test('everything else is left to the browser', () => {
    expect(ask('/assets/newer-2.js')).toBeNull() // a newer build's file, fetched while this one is still in charge
    expect(ask('/', { method: 'POST', page: true })).toBeNull()
    expect(ask('/icon.svg', { origin: 'http://elsewhere' })).toBeNull()
  })
})

test('only this build and the one before it are kept, so open tabs still find their files', () => {
  expect(outdated(['rootline-a', 'rootline-b', 'other', 'rootline-c'], 'rootline-c')).toEqual(['rootline-a'])
  expect(outdated(['rootline-c'], 'rootline-c')).toEqual([])
  // Stores are made anew when their build is installed, so order is age, even for an older build put back.
  expect(outdated(['rootline-a', 'rootline-c', 'rootline-b'], 'rootline-c')).toEqual(['rootline-a'])
})

test('only a worker that follows another one is an update', () => {
  const [first, second] = [{}, {}]
  expect(replaces(first, null)).toBe(false)
  expect(replaces(first, first)).toBe(false) // already in charge, as Safari can report it
  expect(replaces(second, first)).toBe(true)
})

test('a file’s address leads back to the file', () => {
  expect([...FILES].filter((f) => f.endsWith('.html')).map(addressOf)).toEqual(['/', '/app', '/404', '/docs'])
  for (const f of FILES) if (f.endsWith('.html')) expect(fileOf(addressOf(f), (x) => FILES.has(x))).toBe(f)
  for (const p of ['/docs', '/docs/', '/docs//', '/docs/index.html', '/%64ocs']) expect(fileOf(p, (x) => FILES.has(x))).toBe('/docs/index.html')
  expect(fileOf('/%', (x) => FILES.has(x))).toBe('/404.html')
})

test('every page file can be asked for at an address of the site', () => {
  for (const file of ['/index.html', '/app.html', '/tte.html', '/docs/index.html', '/404.html']) expect(fileOf(addressOf(file), (f) => f === '/docs/index.html' || f === '/index.html'), file).toBe(file)
})
