/**
 * Turns results.json into what people read: node bench/compare/report.ts
 * Writes the tables of docs/BENCHMARKS.md between their two markers, and the summary the site's
 * charts are drawn from. Nothing is copied by hand.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Results } from './run.ts'
import { formatBytes, type Measure, MEASURES, METHOD_NAMES, METHOD_ORDER, say, summarise, type Summary } from './summary.ts'

const [START, END] = ['<!-- comparison: made by bench/compare/report.ts -->', '<!-- end of comparison -->']
const TRACES: Record<string, string> = { essay: 'Someone writing', scattered: 'Small edits all over the text' }

export function tables(s: Summary): string {
  const rows = [...new Map(s.cells.map((c) => [`${c.trace} ${c.size} ${c.versions}`, c])).values()]
  const out = (Object.keys(MEASURES) as Measure[]).flatMap((measure) => [
    `#### ${MEASURES[measure].title}`, '',
    `| Writing | Text | Versions | ${METHOD_ORDER.map((m) => METHOD_NAMES[m]).join(' | ')} |`,
    `|---|---:|---:|${METHOD_ORDER.map(() => '---:|').join('')}`,
    ...rows.map((r) => `| ${TRACES[r.trace] ?? r.trace} | ${formatBytes(r.size)} | ${r.versions.toLocaleString('en')} | ${METHOD_ORDER.map((m) => say(s.cells.find((c) => c.trace === r.trace && c.size === r.size && c.versions === r.versions && c.method === m), measure)).join(' | ')} |`),
    '',
  ])
  return out.join('\n')
}

export function insert(doc: string, text: string): string {
  const [a, b] = [doc.indexOf(START), doc.indexOf(END)]
  if (a < 0 || b < a) throw new Error('BENCHMARKS.md has lost the markers around the comparison')
  return `${doc.slice(0, a + START.length)}\n\n${text}\n${doc.slice(b)}`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
  const summary = summarise(JSON.parse(readFileSync(at('results.json'), 'utf8')) as Results)
  const doc = at('../../../../docs/BENCHMARKS.md')
  writeFileSync(doc, insert(readFileSync(doc, 'utf8'), tables(summary)))
  writeFileSync(at('../../../../apps/web/src/charts/comparison.json'), `${JSON.stringify(summary)}\n`)
}
