/**
 * Runs in the worker, before the project's code and beside it. What it needs later is taken now,
 * because the code can change everything it can reach.
 */
import { errorText, say, show, table } from './show.ts'
import { type FromBox, type Level, type Line, type Module, MOST_LINES, MOST_TEXT, type Place, type Result } from './protocol.ts'

/** How many lines are sent one by one, so that they are seen even if the code never comes to rest. */
const AT_ONCE = 200
const LATER = 50

const world = self as unknown as Record<string, unknown> & { onmessage: ((e: MessageEvent) => void) | null; close(): void }
const [later, never, every, stopEvery] = [setTimeout.bind(self), clearTimeout.bind(self), setInterval.bind(self), clearInterval.bind(self)]
const clock = performance.now.bind(performance)
const addressOf = URL.createObjectURL.bind(URL)

world.onmessage = (e: MessageEvent<Module[]>) => {
  world.onmessage = null
  const port = e.ports[0]!
  void start(e.data, port.postMessage.bind(port))
}

async function start(modules: readonly Module[], send: (m: FromBox) => void): Promise<void> {
  // ------------------------------------------------------------ printing
  let waiting: Line[] = []
  let many = 0 // counted by hand, because the code may have replaced what lists can do
  let [lines, size, sent] = [0, 0, 0]
  let cut = false
  const flush = () => {
    if (many > 0) send({ lines: waiting })
    waiting = []
    many = 0
    sent = clock()
  }
  const print = (level: Level, text: string) => {
    if (cut) return
    if (lines >= MOST_LINES || size >= MOST_TEXT) {
      flush()
      cut = true
      send({ lines: [], cut })
      return
    }
    lines++
    text = text.slice(0, MOST_TEXT - size)
    size += text.length
    waiting[many++] = { level, text }
    if (lines <= AT_ONCE || clock() - sent > LATER) flush()
  }
  let indent = ''
  const counts = new Map<string, number>()
  const times = new Map<string, number>()
  const out = (level: Level) => (...args: unknown[]) => print(level, indent + say(args).replaceAll('\n', `\n${indent}`))
  const key = (k: unknown) => (k === undefined ? 'default' : show(k))
  const took = (k: unknown, rest: unknown[], known = times.get(key(k))) => (known === undefined ? print('warn', `${indent}There is no timer ${key(k)}`) : print('log', `${indent}${key(k)}: ${(clock() - known).toFixed(1)} ms${rest.length > 0 ? ` ${say(rest)}` : ''}`))
  const console: Record<string, (...a: unknown[]) => void> = {
    log: out('log'), info: out('info'), warn: out('warn'), error: out('error'), debug: out('debug'), dir: (v) => out('log')(v),
    trace: (...a) => out('log')('Trace:', ...a),
    assert: (ok, ...a) => { if (!ok) out('error')('Assertion failed', ...(a.length > 0 ? [':', ...a] : [])) },
    table: (v) => print('log', table(v)),
    group: (...a) => { if (a.length > 0) out('log')(...a); indent += '  ' },
    groupEnd: () => { indent = indent.slice(2) },
    count: (k) => { const n = (counts.get(key(k)) ?? 0) + 1; counts.set(key(k), n); print('log', `${indent}${key(k)}: ${n}`) },
    countReset: (k) => { counts.delete(key(k)) },
    time: (k) => { times.set(key(k), clock()) },
    timeLog: (k, ...rest) => took(k, rest),
    timeEnd: (k) => { took(k, []); times.delete(key(k)) },
    clear: () => {},
  }
  console.groupCollapsed = console.group!
  world.console = console

  // ------------------------------------------------------------ the end
  const pending = new Set<unknown>()
  let over = false
  let loaded = false
  let began = clock()
  const end = (result: Omit<Result, 'ms' | 'cut'>) => {
    if (over) return
    over = true
    const ms = clock() - began
    flush()
    send({ result: { ...result, ms } })
  }
  const fail = (e: unknown) => {
    let where: Place | null = null
    try {
      where = placeOf(e)
    } catch { /* told without its place */ }
    end({ end: 'error', error: e instanceof Error ? errorText(e) : `Thrown: ${show(e, 1)}`, ...(where && { where }) })
  }
  /** Nothing is left that could still do something. Errors nobody caught are told a little later. */
  const rest = () => { if (loaded && pending.size === 0) later(() => { if (pending.size === 0) later(() => { if (pending.size === 0) end({ end: 'ok' }) }, 0) }, 0) }
  const call = (f: unknown, args: unknown[]) => { if (typeof f === 'function') (f as (...a: unknown[]) => void)(...args) }
  world.setTimeout = (f: unknown, ms?: number, ...args: unknown[]) => {
    const id = later(() => {
      pending.delete(id)
      try { call(f, args) } finally { rest() }
    }, ms)
    pending.add(id)
    return id
  }
  world.setInterval = (f: unknown, ms?: number, ...args: unknown[]) => {
    const id = every(() => call(f, args), ms)
    pending.add(id)
    return id
  }
  world.clearTimeout = world.clearInterval = (id: unknown) => {
    never(id as number)
    stopEvery(id as number)
    if (pending.delete(id)) rest()
  }
  world.close = () => end({ end: 'ok' })
  addEventListener('error', (e) => { e.preventDefault(); fail(e.error ?? e.message) })
  addEventListener('unhandledrejection', (e) => { e.preventDefault(); fail(e.reason) })

  // ------------------------------------------------------------ the modules
  const paths = new Map<string, string>()
  const urls: string[] = []
  for (const { path, code } of modules) {
    const url = addressOf(new Blob([code.map((c) => (typeof c === 'number' ? urls[c]! : c)).join('')], { type: 'text/javascript' }))
    urls.push(url)
    paths.set(url, path)
  }
  /** Browsers tell the place of an error in three ways. Only places in the project's files count. */
  function placeOf(e: unknown): Place | null {
    if (typeof e !== 'object' || e === null) return null
    const x = e as { stack?: unknown; fileName?: unknown; lineNumber?: unknown; columnNumber?: unknown; sourceURL?: unknown; line?: unknown; column?: unknown }
    for (const [, url, line, column] of typeof x.stack === 'string' ? x.stack.matchAll(/(blob:[^\s():]+(?::\/\/[^\s():]*)?[^\s():]*):(\d+):(\d+)/g) : []) {
      const path = paths.get(url!)
      if (path !== undefined) return { path, line: Number(line), column: Number(column) }
    }
    for (const [url, line, column] of [[x.fileName, x.lineNumber, x.columnNumber], [x.sourceURL, x.line, x.column]]) {
      const path = paths.get(String(url))
      if (path !== undefined && typeof line === 'number' && line > 0) return { path, line, column: typeof column === 'number' ? column : 1 }
    }
    return null
  }

  began = clock()
  send({ began: true })
  try {
    await import(/* @vite-ignore */ urls.at(-1)!)
    loaded = true
    rest()
  } catch (e) {
    fail(e)
  }
}
