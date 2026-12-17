/** A small server for a built site. It follows the same rules the real host will. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileOf } from '../src/offline/pages.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json',
}

export const isPage = (path: string) => !/\.[a-z0-9]+$/i.test(path)

export function sendPage(dir: string, path: string, res: ServerResponse): void {
  const file = fileOf(path, (f) => existsSync(join(dir, f)))
  res.writeHead(file === '/404.html' ? 404 : 200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' })
  res.end(readFileSync(join(dir, file)))
}

export const serveSite = (dir: string) => (req: IncomingMessage, res: ServerResponse): void => {
  const path = decodeURIComponent(new URL(req.url!, 'http://site').pathname)
  if (isPage(path)) return sendPage(dir, path, res)
  const file = join(dir, normalize(path))
  if (!file.startsWith(join(dir)) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
  res.end(readFileSync(file))
}
