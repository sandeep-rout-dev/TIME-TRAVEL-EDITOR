// The host's settings, checked against the site they are for.
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { isApp } from '../src/offline/pages.ts'
import { asFile, FILE, headersFor, HOST } from './host.ts'
import { serveSite } from './serve.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r/g, '') // as browsers read it
const policy = () => Object.fromEntries(headersFor('/')['content-security-policy']!.split('; ').map((d) => [d.slice(0, d.indexOf(' ')), d.slice(d.indexOf(' ') + 1)]))

// On Vercel the settings were once missing from its copy (see host.ts). Then there is nothing to compare.
test.skipIf(process.env.VERCEL && !JSON.parse(readFileSync(FILE, 'utf8')).headers)('vercel.json is made from these settings: npm run host -w @rootline/web', () => {
  expect(readFileSync(FILE, 'utf8').replace(/\r/g, '')).toBe(asFile())
})

test('the policy lets the start-up scripts of the pages run, and no others', () => {
  const hashes = ['index.html', 'app.html'].map((page) => {
    const scripts = [...read(`../${page}`).matchAll(/<script>([\s\S]*?)<\/script>/g)]
    expect(scripts, page).toHaveLength(1)
    return `'sha256-${createHash('sha256').update(scripts[0]![1]!).digest('base64')}'`
  })
  expect(policy()['script-src']).toBe(["'self'", ...new Set(hashes)].join(' '))
})

test('pages may connect only to their own address, and may not be framed', () => {
  expect(policy()).toMatchObject({ 'default-src': "'self'", 'connect-src': "'self'", 'form-action': "'self'", 'object-src': "'none'", 'base-uri': "'none'", 'frame-ancestors': "'none'" })
  expect(headersFor('/app/some-id')).toMatchObject({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' })
})

test('the frame that runs code can reach nothing, and no other page gets its policy', () => {
  const box = headersFor('/assets/box-1a2b')
  expect(box['content-security-policy']).toMatch(/default-src 'none'.*connect-src 'none'.*frame-ancestors 'self'.*sandbox allow-scripts$/)
  expect(box['cache-control']).toContain('immutable') // it is not in the offline copy of every browser
  for (const p of ['/', '/app', '/app/assets/box-1', '/assets/a.js', '/docs', '/nowhere']) expect(headersFor(p)['content-security-policy'], p).toContain("script-src 'self' 'sha256-")
})

test('every address of the app gives the app, and no other does', () => {
  const rewritten = (path: string) => HOST.rewrites.find(({ source }) => new RegExp(`^${source.replace('/:path*', '(/.*)?')}$`).test(path))?.destination
  for (const p of ['/app', '/app/some-id', '/app/a/b', '/under-the-hood', '/under-the-hood/x', '/', '/docs', '/apple', '/docs/app', '/nowhere']) expect(rewritten(p), p).toBe(isApp(p) ? '/app' : undefined)
  expect(HOST).toMatchObject({ cleanUrls: true, trailingSlash: false, outputDirectory: 'apps/web/dist' })
})

test('named files are kept for good, and a new version of the site is always noticed', () => {
  expect(headersFor('/assets/app-1.js')['cache-control']).toBe('public, max-age=31536000, immutable')
  for (const p of ['/sw.js', '/', '/app', '/icon.svg']) expect(headersFor(p)['cache-control'], p).toBe('public, max-age=0, must-revalidate')
})

test('nothing is published before the checks of the types, the engine and the site', () => {
  const steps = HOST.buildCommand.split(' && ')
  expect(steps).toEqual(['npm run typecheck', 'npm test -w @rootline/core -- --exclude test/compare.test.ts', 'npm test -w @rootline/web', 'npm run build'])
  expect(JSON.parse(read('../../../package.json')).engines.node).toBe('26.x')
})

test('the server used by the tests sends what the host will send', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rootline-host-'))
  mkdirSync(join(dir, 'assets'))
  for (const f of ['index.html', 'app.html', '404.html', 'sw.js', 'assets/a.js']) writeFileSync(join(dir, f), '')
  const server = createServer(serveSite(dir))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  try {
    for (const p of ['/', '/app/x', '/sw.js', '/assets/a.js', '/nowhere']) {
      const { headers } = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${p}`)
      expect(Object.fromEntries(Object.keys(headersFor(p)).map((k) => [k, headers.get(k)])), p).toEqual(headersFor(p))
    }
  } finally {
    server.close()
    rmSync(dir, { recursive: true })
  }
})
