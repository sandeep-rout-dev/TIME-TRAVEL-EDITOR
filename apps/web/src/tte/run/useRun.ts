import { BreakSearch, type Project, type Run } from '@rootline/core'
import { useEffect, useRef, useState } from 'react'
import type { Steps } from '../timeline/steps.ts'
import { canRun, hintFor, importOf, modulesOf, syntaxAt } from './modules.ts'
import { LIMIT, type Line, type Result } from './protocol.ts'
import { runModules, type Running, warm } from './runner.ts'

export interface Output {
  entry: number
  file: number
  path: string
  lines: Line[]
  /** False while the parts that are needed to run code are loaded. */
  begun: boolean
  /** Null while it runs. */
  result: Result | null
  /** The file of the error, if it is one of the project. */
  where: Run['where'] | null
  hint: string | null
  /** The code was never started. */
  trouble?: string
}

/** What the search for the break is doing, or has found. */
export type Search = { tried: number; at: number } | { good: number; bad: number; file: number } | { none: true; tried: number; of: number } | { trouble: string }

/** The file to run: the one that was chosen, or where a program usually starts. */
export function mainFile(p: Project, entry: number, chosen: number | null, active: number | null): number | null {
  const deep = (path: string) => path.split('/').length
  const all = p.files(entry).filter((f) => canRun(f.path)).sort((a, b) => deep(a.path) - deep(b.path))
  const has = (file: number | null) => (all.some((f) => f.file === file) ? file : null)
  return has(chosen) ?? all.find((f) => /(^|\/)(index|main|app)\.m?js$/i.test(f.path))?.file ?? has(active) ?? all[0]?.file ?? null
}

interface Done { result: Result; where: Run['where'] | null; /** False if the files could not even be put together. */ began: boolean }

/** Some downloads are never answered, and the browser then waits for ever. */
const LOADS = 10_000
const inTime = <T>(what: Promise<T>, or: string) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([what, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(or)), LOADS) })]).finally(() => clearTimeout(timer))
}

/** Runs one file as the project was at an entry. */
function begin(p: Project, entry: number, file: number, onLines?: (lines: Line[]) => void, onBegin: () => void = () => {}): Running & { done: Promise<Done> } {
  const files = new Map(p.files(entry).map((f) => [f.path, f.file]))
  const path = p.version(entry).tree.get(file)!.path
  let running: Running | null = null
  let stopped = false
  const none: Done = { result: { end: 'stopped', ms: 0 }, where: null, began: false }
  let giveUp = () => {}
  const given = new Promise<Done>((ok) => { giveUp = () => ok(none) })
  const work = async (): Promise<Done> => {
    const { parser } = (await inTime(import('@codemirror/lang-javascript'), 'The part that reads JavaScript could not be loaded. Reload the page to try again')).javascriptLanguage
    const texts = new Map([...files].map(([name, f]) => [name, () => p.text(f, entry)]))
    const made = modulesOf(parser, texts, path)
    if ('problem' in made) return { result: { end: 'error', ms: 0, error: made.problem.message }, where: { file: files.get(made.problem.path)!, line: made.problem.line }, began: false }
    await warm()
    if (stopped) return none
    running = runModules(made.modules, onLines)
    onBegin()
    const result = await running.result
    if (result.where && files.has(result.where.path)) return { result, where: { file: files.get(result.where.path)!, line: result.where.line }, began: true }
    // Not every browser says where the writing is wrong. Then the editor's own parser does, if it can.
    if (result.error?.startsWith('SyntaxError')) {
      const named = importOf(result.error, made.modules.filter((m) => canRun(m.path)).map((m) => [m.path, texts.get(m.path)!()] as const))
      if (named) return { result, where: { file: files.get(named.path)!, line: named.line }, began: true }
      for (const m of made.modules) {
        const line = m.path.endsWith('.json') ? null : syntaxAt(parser, texts.get(m.path)!())
        if (line !== null) return { result, where: { file: files.get(m.path)!, line }, began: true }
      }
    }
    return { result, where: null, began: true }
  }
  const done = Promise.race([work(), given])
  return {
    done, result: done.then((d) => d.result),
    stop: () => {
      stopped = true
      if (running) running.stop()
      else giveUp()
    },
  }
}

const asRun = (entry: number, file: number, { result, where }: Done): Run => {
  const error = result.end === 'slow' ? `It did not end within ${LIMIT / 1000} seconds` : result.error
  return { entry, file, at: Date.now(), ms: result.ms, ok: result.end === 'ok', ...(error !== undefined && { error }), ...(where && { where }) }
}

export function useRun({ project, writable, save, changed }: { project: Project; writable: boolean; /** Before code is run, in case it takes the tab down with it. */ save(): Promise<unknown>; changed(): void }) {
  const [output, setOutput] = useState<Output | null>(null)
  const [search, setSearch] = useState<Search | null>(null)
  const current = useRef<{ stop(): void } | null>(null)
  useEffect(() => () => current.current?.stop(), [project])

  const record = (run: Run) => {
    if (!writable) return
    project.addRun(run)
    changed()
  }
  const stop = () => current.current?.stop()

  const run = async (entry: number, file: number) => {
    stop()
    let job: ReturnType<typeof begin> | null = null
    let given = false
    const me = { stop: () => { given = true; job?.stop() } }
    current.current = me
    /** Another run may have begun since. Then this one has nothing more to say. */
    const mine = () => current.current === me
    setSearch(null)
    if (writable && entry === project.head.id) project.seal()
    const path = project.version(entry).tree.get(file)!.path
    setOutput({ entry, file, path, lines: [], begun: false, result: null, where: null, hint: null })
    const change = (f: (o: Output) => Output) => { if (mine()) setOutput((o) => (o ? f(o) : o)) }
    await save().catch(() => { /* the page says so itself */ })
    if (!mine()) return
    if (given) {
      change((o) => ({ ...o, result: { end: 'stopped', ms: 0 } }))
      current.current = null
      return
    }
    job = begin(project, entry, file, (lines) => change((o) => ({ ...o, lines: [...o.lines, ...lines] })), () => change((o) => ({ ...o, begun: true })))
    try {
      const done = await job.done
      change((o) => ({ ...o, result: done.result, where: done.where, hint: done.result.error ? hintFor(done.result.error) : null }))
      if (done.began && done.result.end !== 'stopped') record(asRun(entry, file, done))
    } catch (e) {
      change((o) => ({ ...o, result: { end: 'error', ms: 0 }, trouble: e instanceof Error ? e.message : String(e) }))
    }
    if (mine()) current.current = null
  }

  /** Runs earlier moments until two neighbours are found of which one worked and the next did not. */
  const find = async (steps: Steps, entry: number, file: number) => {
    stop()
    const points: number[] = []
    for (let id: number | null = entry; id !== null; id = steps.since(id)) {
      const path = project.version(id).tree.get(file)?.path
      // It may have been deleted for a while, and brought back.
      if (path !== undefined && canRun(path)) points.push(id)
    }
    points.reverse()
    const place = new Map(points.map((id, i) => [id, i]))
    const known = new Map<number, boolean>()
    for (const r of project.runs) if (r.file === file && place.has(r.entry)) known.set(place.get(r.entry)!, r.ok)
    const s = new BreakSearch(points.length, known)
    let go = true
    let job: ReturnType<typeof begin> | null = null
    const me = { stop: () => { go = false; job?.stop(); setSearch(null) } }
    current.current = me
    let tried = 0
    const seen = new Set<number>()
    try {
      for (let i = s.next(); i !== null; i = s.next()) {
        setSearch({ tried: tried++, at: points[i]! })
        seen.add(i)
        job = begin(project, points[i]!, file)
        const done = await job.done
        if (!go) return
        if (done.began) record(asRun(points[i]!, file, done))
        s.tell(i, done.result.end === 'ok')
      }
      const { found } = s
      if (go) setSearch(typeof found === 'object' && found ? { good: points[found.good]!, bad: points[found.bad]!, file } : { none: true, tried: new Set([...known.keys(), ...seen, points.length - 1]).size, of: points.length })
    } catch (e) {
      if (go) setSearch({ trouble: e instanceof Error ? e.message : String(e) })
    }
    if (current.current === me) current.current = null
  }

  return {
    output, search, run, find, stop,
    clear: () => { stop(); setOutput(null); setSearch(null) },
    running: (output !== null && output.result === null) || (search !== null && typeof search === 'object' && 'at' in search),
  }
}

/** Loads what is needed to run code while nothing else is going on, so that it is also there without a connection. */
export function useWarm(on: boolean): void {
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => { warm().catch(() => { /* tried again when it is needed */ }) }, 2000)
    return () => clearTimeout(t)
  }, [on])
}
