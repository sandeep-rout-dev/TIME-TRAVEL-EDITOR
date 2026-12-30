/** This engine beside the two usual ways of keeping history. Every point comes from comparison.json, which the benchmark writes. */
import { useState } from 'react'
import { formatBytes, METHOD_NAMES, type Measure, MEASURES, type Summary } from '../../../../packages/core/bench/compare/summary.ts'
import { Choice } from '../ui/basic.tsx'
import { LineChart, TradeOff } from './Chart.tsx'
import measured from './comparison.json'
import { seriesOf } from './scale.ts'

export const MEASURED = measured as unknown as Summary
const KINDS = [['essay', 'Someone writing'], ['scattered', 'Edits all over']] as const
const USUAL = 100_000

export function Comparison({ data = MEASURED, measures }: { data?: Summary; measures: readonly Measure[] }) {
  const sizes = [...new Set(data.cells.map((c) => c.size))].sort((a, b) => a - b)
  const [size, setSize] = useState(sizes.includes(USUAL) ? USUAL : sizes[0])
  const [trace, setTrace] = useState<(typeof KINDS)[number][0]>('essay')
  if (size === undefined) return null
  const cells = data.cells.filter((c) => c.trace === trace && c.size === size)
  const most = Math.max(...cells.map((c) => c.versions))
  const last = cells.filter((c) => c.versions === most)
  const absent = last.filter((c) => !c.values)
  return (
    <>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-3 text-base">
        <Choice label="Length of the text" value={String(size)} onChange={(v) => setSize(Number(v))} options={sizes.map((s) => [String(s), formatBytes(s)] as const)} />
        <Choice label="Kind of writing" value={trace} onChange={setTrace} options={KINDS} />
      </div>
      <TradeOff
        title={`Memory against speed, ${most.toLocaleString('en')} versions of ${formatBytes(size)}`}
        places={last.flatMap((c) => (c.values ? [{ method: c.method, bytes: c.values.memory[0], ms: c.values.open[0] }] : []))}
        missing={absent.length > 0 && absent.map((c) => `${METHOD_NAMES[c.method]} not shown: ${c.calculated ? `all versions would need ${formatBytes(c.calculated)} (calculated).` : `${c.over}.`}`).join(' ')}
      />
      {measures.map((m) => {
        const series = seriesOf(data, { trace, size, measure: m })
        return <LineChart key={m} title={MEASURES[m].title} series={series} format={MEASURES[m].format} note={series.some((s) => s.points.some((p) => p.calculated)) && 'A hollow mark was calculated, not measured.'} />
      })}
    </>
  )
}
