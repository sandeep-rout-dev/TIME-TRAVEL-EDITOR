/** The host's settings, from vercel.json, so that the test server and the real site follow the same ones. */
import { readFileSync } from 'node:fs'

interface Host {
  buildCommand: string
  outputDirectory: string
  cleanUrls: boolean
  trailingSlash: boolean
  rewrites: { source: string; destination: string }[]
  headers: { source: string; headers: { key: string; value: string }[] }[]
}
export const HOST = JSON.parse(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8')) as Host

/** What the host sends with an address. Later rules win. The first line is what Vercel does without being told. */
export function headersFor(path: string): Record<string, string> {
  const out: Record<string, string> = { 'cache-control': 'public, max-age=0, must-revalidate' }
  for (const { source, headers } of HOST.headers) {
    if (new RegExp(`^${source.replaceAll('.js', '\\.js')}$`).test(path)) for (const { key, value } of headers) out[key.toLowerCase()] = value
  }
  return out
}
