/** A small server for a built site. It follows the same rules the real host will. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fileOf } from '../src/offline/pages.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json',
}

const packed = new Map<string, Uint8Array>()

/** Text goes out compressed, as any real host would send it. */
function send(req: IncomingMessage, res: ServerResponse, file: string, status: number, headers: Record<string, string>): void {
  const type = TYPES[extname(file)] ?? 'application/octet-stream'
  let data: Uint8Array = readFileSync(file)
  if (/text|json|svg|javascript/.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
    const key = `${file}:${statSync(file).mtimeMs}`
    if (!packed.has(key)) packed.set(key, gzipSync(data))
    data = packed.get(key)!
    headers = { ...headers, 'content-encoding': 'gzip' }
  }
  res.writeHead(status, { 'content-type': type, vary: 'accept-encoding', ...headers })
  res.end(data)
}

export const isPage = (path: string) => !/\.[a-z0-9]+$/i.test(path)

export function sendPage(dir: string, path: string, req: IncomingMessage, res: ServerResponse): void {
  const file = fileOf(path, (f) => existsSync(join(dir, f)))
  send(req, res, join(dir, file), file === '/404.html' ? 404 : 200, { 'cache-control': 'no-cache' })
}

export const serveSite = (dir: string) => (req: IncomingMessage, res: ServerResponse): void => {
  const path = decodeURIComponent(new URL(req.url!, 'http://site').pathname)
  if (isPage(path)) return sendPage(dir, path, req, res)
  const file = join(dir, normalize(path))
  if (!file.startsWith(join(dir)) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end()
    return
  }
  send(req, res, file, 200, { 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
}
