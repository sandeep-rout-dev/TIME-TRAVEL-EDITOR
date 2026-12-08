// Prints a Markdown table; each cell is the median of 5 fresh processes.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const worker = fileURLToPath(new URL('./worker.ts', import.meta.url))
const median = (xs: number[]): number => xs.sort((a, b) => a - b)[xs.length >> 1]!
type Row = Record<'editUs' | 'bytes' | 'readUs' | 'stringMs' | 'height', number>

for (const mode of ['words', 'typing', 'random']) {
  console.log(`\n### ${mode}\n\n| Document | Leaf max | µs/edit | Bytes/version | µs/charAt | ms/toString | Height |`)
  console.log('|---|---:|---:|---:|---:|---:|---:|')
  for (const [name, size] of [['1 KB', 1e3], ['100 KB', 1e5], ['1 MB', 1e6]] as const) {
    for (const leaf of [64, 128, 256, 512, 1024, 2048]) {
      const rows = Array.from({ length: 5 }, () =>
        JSON.parse(execFileSync(process.execPath, ['--expose-gc', worker, String(size), String(leaf), mode], { encoding: 'utf8' })) as Row)
      const m = (k: keyof Row, digits: number) => median(rows.map((r) => r[k])).toFixed(digits)
      console.log(`| ${name} | ${leaf} | ${m('editUs', 2)} | ${m('bytes', 0)} | ${m('readUs', 3)} | ${m('stringMs', 2)} | ${m('height', 0)} |`)
    }
  }
}
