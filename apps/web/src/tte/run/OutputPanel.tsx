import type { Project } from '@rootline/core'
import { Play, Square, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { plural } from '../../ui/files.ts'
import { moment } from '../format.ts'
import { Grip, pathOf } from '../parts/Panes.tsx'
import { changeSettings, LIMITS, useSettings } from '../settings.ts'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { canRun } from './modules.ts'
import { LIMIT } from './protocol.ts'
import type { Output, Search } from './useRun.ts'

const ms = (v: number) => (v < 1 ? 'under 1 ms' : v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(1)} s`)

export function OutputPanel({ project, steps, output, search, running, shown, head, file, writable, onFile, onRun, onStop, onFind, onPlace, onLook, onCompare, onRestore, onClose }: {
  project: Project; steps: Steps; output: Output | null; search: Search | null; running: boolean; shown: number; head: number; /** What Run would run. */ file: number | null; writable: boolean
  onFile(file: number): void; onRun(): void; onStop(): void; onFind(): void
  onPlace(entry: number, file: number, line: number): void; onLook(entry: number): void; onCompare(good: number, bad: number): void; onRestore(entry: number): void; onClose(): void
}) {
  const { out } = useSettings()
  const box = useRef<HTMLDivElement>(null)
  const count = output?.lines.length ?? 0
  const low = useRef(true)
  useEffect(() => { if (low.current) box.current!.scrollTop = box.current!.scrollHeight }, [count, output?.result, search])
  const files = project.files(shown).filter((f) => canRun(f.path))
  const result = output?.result
  const failed = result && !output.trouble && (result.end === 'error' || result.end === 'slow')
  const when = (entry: number) => (entry === head ? 'now' : moment(project.version(entry).updatedAt))
  return (
    <section className="out" aria-label="Output" style={{ height: out }}>
      <Grip row label="Height of the output" value={out} limits={LIMITS.out} step={-24} onChange={(v) => changeSettings({ out: v })} read={(y) => box.current!.getBoundingClientRect().bottom - y} />
      <header>
        <h2>Output</h2>
        {files.length > 0 && <label><span className="sr-only">File to run</span><select value={file ?? ''} onChange={(e) => onFile(Number(e.target.value))}>{files.map((f) => <option key={f.file} value={f.file}>{f.path}</option>)}</select></label>}
        {running ? <button type="button" className="b small" onClick={onStop}><Square size={12} />Stop</button> : <button type="button" className="b small" disabled={file === null} onClick={onRun}><Play size={12} />{shown === head ? 'Run' : 'Run this moment'}</button>}
        <p role="status">
          {search && 'at' in search ? `Running ${when(search.at)}, try ${search.tried + 1}` : output && !result ? (output.begun ? 'Running' : 'Getting ready') : result ? `${output.path}, ${when(output.entry)}: ${output.trouble ? 'not started' : result.end === 'ok' ? `ended after ${ms(result.ms)}` : result.end === 'stopped' ? 'stopped' : result.end === 'slow' ? 'ended by TTE' : 'ended with an error'}` : ''}
        </p>
        <button type="button" className="ic" aria-label="Close the output" title="Close" onClick={onClose}><X size={15} /></button>
      </header>
      <div className="printed" ref={box} tabIndex={0} role="region" aria-label="What was printed" onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollTop + el.clientHeight > el.scrollHeight - 30 }}>
        {!output && !search && <p className="quiet">{file === null ? 'There is no JavaScript file to run at this moment. Other languages have colours here, but can’t be run.' : 'Runs JavaScript here in the browser, without a network and apart from your files. What your code prints with console.log appears here.'}</p>}
        {output?.lines.map((l, i) => <pre key={i} className={l.level}>{(l.level === 'warn' || l.level === 'error') && <span className="sr-only">{l.level === 'warn' ? 'Warning: ' : 'Error: '}</span>}{l.text || ' '}</pre>)}
        {result?.cut && <p className="quiet">More was printed. Only the beginning is kept.</p>}
        {result?.end === 'ok' && count === 0 && <p className="quiet">It ended without printing anything.</p>}
        {output?.trouble && <p className="wrong" role="alert">{output.trouble}.</p>}
        {failed && (
          <div className="wrong">
            <pre>{result.end === 'slow' ? `It did not end within ${LIMIT / 1000} seconds, so TTE ended it.` : result.error}</pre>
            {output.where && <button type="button" onClick={() => onPlace(output.entry, output.where!.file, output.where!.line)}>{pathOf(project, output.where.file, output.entry)}, line {output.where.line}</button>}
            {output.hint && <p>{output.hint}</p>}
            {!search && steps.since(output.entry) !== null && <p><button type="button" className="b small" onClick={onFind}>Find where it broke</button></p>}
          </div>
        )}
        {search && 'none' in search && <p className="broke" role="status">{search.tried === search.of ? `It ended with an error at every one of the ${plural(search.of, 'moment')} that have this file.` : `None of the ${plural(search.tried, 'moment')} that were tried ended without an error. ${plural(search.of, 'moment')} have this file.`}</p>}
        {search && 'trouble' in search && <p className="wrong" role="alert">{search.trouble}.</p>}
        {search && 'good' in search && (
          <div className="broke" role="status">
            <p><b className="good">{when(search.good)}</b> it worked. {steps.since(search.bad) === search.good ? 'In the next step' : 'At the next moment that has this file'}, <b className="bad">{when(search.bad)}</b>, it did not: {describe(project, steps.of(search.bad))}.</p>
            <p>
              <button type="button" className="b small main" onClick={() => onCompare(search.good, search.bad)}>See what changed</button>
              <button type="button" className="b small" onClick={() => onLook(search.good)}>Look at the one that worked</button>
              <button type="button" className="b small" disabled={!writable} onClick={() => onRestore(search.good)}>Restore it</button>
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
