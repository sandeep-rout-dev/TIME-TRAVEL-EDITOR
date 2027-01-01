/** The page's side of running code: one hidden frame, one run at a time. */
import address from 'virtual:box'
import { type FromBox, type Job, LIMIT, type Line, type Module, type Result, type ToBox } from './protocol.ts'

const START = 10_000
let frame: Promise<HTMLIFrameElement> | null = null

/** Loads the frame, if it is not there yet. Once loaded it is also there without a connection. */
export function warm(): Promise<HTMLIFrameElement> {
  return frame ??= new Promise<HTMLIFrameElement>((ok, no) => {
    const el = document.createElement('iframe')
    el.setAttribute('sandbox', 'allow-scripts') // and nothing more: no origin, no storage, no windows
    el.title = 'Running code'
    el.tabIndex = -1
    el.setAttribute('aria-hidden', 'true')
    el.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
    const give = (failed: boolean) => {
      clearTimeout(timer)
      removeEventListener('message', ready)
      if (!failed) return ok(el)
      el.remove()
      frame = null
      no(new Error(navigator.onLine ? 'The part that runs code could not be loaded' : 'The part that runs code has to be loaded once with a connection'))
    }
    const ready = (e: MessageEvent<FromBox>) => { if (e.source === el.contentWindow && Object(e.data).ready === true) give(false) }
    const timer = setTimeout(() => give(true), START)
    addEventListener('message', ready)
    el.src = address
    document.body.append(el)
  })
}

export interface Running { result: Promise<Result>; stop(): void }

/** Runs modules, the last of them being the one to begin with. */
export function runModules(modules: Module[], onLines: (lines: Line[]) => void = () => {}, limit = LIMIT): Running {
  const { port1: port, port2 } = new MessageChannel()
  let stopped = false
  let started = false
  const result = warm().then((el) => new Promise<Result>((ok) => {
    if (stopped) return ok({ end: 'stopped', ms: 0 })
    port.onmessage = (e: MessageEvent<FromBox>) => {
      if ('lines' in e.data) onLines(e.data.lines)
      else if ('result' in e.data) {
        ok(e.data.result)
        port.close()
      }
    }
    started = true
    // The frame has no origin that could be named here. It gets only the code that is to be run.
    el.contentWindow!.postMessage({ job: { modules, limit } satisfies Job } satisfies ToBox, '*', [port2])
  }))
  return {
    result,
    stop: () => {
      stopped = true
      if (started) port.postMessage({ stop: true } satisfies ToBox)
    },
  }
}
