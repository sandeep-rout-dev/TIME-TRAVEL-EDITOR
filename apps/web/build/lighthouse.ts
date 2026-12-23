/**
 * Lighthouse on the built start page: `npm run lighthouse`. Prints the median of 5 runs each for
 * a phone and a computer. The phone and the computer are simulated on this machine. For the
 * published site: `node build/lighthouse.ts 5 https://…`
 */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { launch } from 'chrome-launcher'
import lighthouse, { desktopConfig } from 'lighthouse'
import { serveSite } from './serve.ts'

const RUNS = Number(process.argv[2] ?? 5)
const server = createServer(serveSite(resolve(import.meta.dirname, '../dist')))
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
const url = process.argv[3] ?? `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]!

for (const [name, config] of [['phone', undefined], ['computer', desktopConfig]] as const) {
  const scores: Record<string, number[]> = {}
  const metrics: Record<string, number[]> = {}
  const failed = new Set<string>()
  for (let i = 0; i < RUNS; i++) {
    const chrome = await launch({ chromeFlags: ['--headless=new'] })
    try {
      const { lhr } = (await lighthouse(url, { port: chrome.port, logLevel: 'error' }, config))!
      for (const c of Object.values(lhr.categories)) (scores[c.title] ??= []).push(Math.round((c.score ?? 0) * 100))
      for (const id of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift']) (metrics[id] ??= []).push(lhr.audits[id]!.numericValue!)
      for (const c of Object.values(lhr.categories)) for (const ref of c.auditRefs) {
        const a = lhr.audits[ref.id]!
        if (ref.weight > 0 && a.score !== null && a.score < 0.9) failed.add(`${c.title}: ${a.title}`)
      }
    } finally {
      try { chrome.kill() } catch { /* Windows can hold its folder for a moment */ }
    }
  }
  console.log(name, Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, { median: median(v), all: v.join(' ') }])))
  console.log(name, Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, +median(v).toFixed(3)])), [...failed])
}
server.close()
