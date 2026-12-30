/**
 * The host's settings. vercel.json is made from them: npm run host -w @rootline/web
 * They live here so that the tests, which also run while Vercel builds, don't depend on its copy of
 * that file: with the project's Root Directory set to apps/web, the settings were missing there.
 * On Vercel the Root Directory must be empty. The test server follows the same settings.
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** What a page may load, and where it may connect: only to its own address. */
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'sha256-XPzrZxb7HQT5JzQodE3T0I41zngANvaR1QmcOy4Lm6o=' 'sha256-fDGwO2D1nEUJPtstjIqKgRW0g2goxpK3LHqKPLs33yw='",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

const KEPT = 'public, max-age=31536000, immutable'
/** Asked for anew each time. This is also what Vercel does without being told. */
const FRESH = 'public, max-age=0, must-revalidate'

export const HOST = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  framework: null,
  // Without the engine's timing tests, which need a quiet machine.
  buildCommand: 'npm run typecheck && npm test -w @rootline/core -- --exclude test/compare.test.ts && npm test -w @rootline/web && npm run build',
  outputDirectory: 'apps/web/dist',
  cleanUrls: true,
  trailingSlash: false,
  rewrites: [
    { source: '/app/:path*', destination: '/app' },
    { source: '/under-the-hood/:path*', destination: '/app' },
    { source: '/next/:path*', destination: '/tte' },
  ],
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'Content-Security-Policy', value: POLICY },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: KEPT }] },
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: FRESH }] },
  ],
}

export const FILE = new URL('../../../vercel.json', import.meta.url)
export const asFile = () => `${JSON.stringify(HOST, null, 2)}\n`

/** What the host sends with an address. Later rules win. */
export function headersFor(path: string): Record<string, string> {
  const out: Record<string, string> = { 'cache-control': FRESH }
  for (const { source, headers } of HOST.headers) {
    if (new RegExp(`^${source.replaceAll('.js', '\\.js')}$`).test(path)) for (const { key, value } of headers) out[key.toLowerCase()] = value
  }
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(FILE, asFile())
