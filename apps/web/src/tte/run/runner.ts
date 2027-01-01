/** The page's side of running code. Every run gets a frame of its own, so that nothing is left of the one before. */
import address from 'virtual:box'
import { type FromBox, type Job, LIMIT, type Line, type Module, type Result, START, type ToBox } from './protocol.ts'
import { Sieve } from './sieve.ts'

const LOADS = 10_000
/** How long the frame has to answer after it should have: then it is taken down from here. */
const LATE = 3000
const STOPS = 500

/** One frame is made ahead. Once it was loaded, the browser also has it without a connection. */
let ready: Promise<HTMLIFrameElement> | null = null

export function warm(): Promise<HTMLIFrameElement> {
  return ready ??= new Promise<HTMLIFrameElement>((ok, no) => {
    const el = document.createElement('iframe')
    el.setAttribute('sandbox', 'allow-scripts') // and nothing more: no origin, no storage, no windows
    el.title = 'Running code'
    el.tabIndex = -1
    el.setAttribute('aria-hidden', 'true')
    el.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
    const give = (failed: boolean) => {
      clearTimeout(timer)
      removeEventListener('message', hear)
      if (!failed) return ok(el)
      el.remove()
      ready = null
      no(new Error(navigator.onLine ? 'The part that runs code could not be loaded' : 'The part that runs code has to be loaded once with a connection'))
    }
    const hear = (e: MessageEvent<FromBox>) => { if (e.source === el.contentWindow && Object(e.data).ready === true) give(false) }
    const timer = setTimeout(() => give(true), LOADS)
    addEventListener('message', hear)
    el.src = address
    document.body.append(el)
  })
}

export interface Running { result: Promise<Result>; stop(): void }

/** Runs modules, the last of them being the one to begin with. */
export function runModules(modules: Module[], onLines: (lines: Line[]) => void = () => {}, limit = LIMIT): Running {
  const { port1: port, port2 } = new MessageChannel()
  const sieve = new Sieve()
  let stopped = false
  let stop = () => {}
  const frame = warm()
  ready = null // this one is taken
  const result = frame.then((el) => new Promise<Result>((ok) => {
    const began = performance.now()
    const end = (r: Result) => {
      clearTimeout(late)
      port.close()
      el.remove() // with everything that the code may have started in it
      ok(r)
      setTimeout(() => { warm().catch(() => { /* tried again when it is needed */ }) }, 200)
    }
    const after = () => performance.now() - began
    let late = setTimeout(() => end({ end: 'error', ms: after(), error: 'The code took down the part of the browser it ran in, perhaps because it needed too much memory' }), START + limit + LATE)
    if (stopped) return end({ end: 'stopped', ms: 0 })
    port.onmessage = (e: MessageEvent<FromBox>) => {
      if ('lines' in e.data) {
        const lines = sieve.take(e.data.lines)
        if (lines.length > 0) onLines(lines)
      } else if ('result' in e.data) end(sieve.result(e.data.result))
    }
    stop = () => {
      port.postMessage({ stop: true } satisfies ToBox)
      clearTimeout(late)
      late = setTimeout(() => end({ end: 'stopped', ms: after() }), STOPS)
    }
    // The frame has no origin that could be named here. It gets only the code that is to be run.
    el.contentWindow!.postMessage({ job: { modules, limit } satisfies Job } satisfies ToBox, '*', [port2])
  }))
  return { result, stop: () => { stopped = true; stop() } }
}
