import { describe, expect, test } from 'vitest'
import { answer, outdated } from './answer.ts'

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
  // The same build put back later is created last again, so order is the age.
  expect(outdated(['rootline-a', 'rootline-c', 'rootline-b'], 'rootline-c')).toEqual(['rootline-a'])
})
