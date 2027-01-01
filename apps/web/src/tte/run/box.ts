/**
 * The frame that code is run in. Its page has a policy that allows no connection to anywhere, and a
 * sandbox without an origin, so the code can reach neither the network nor anything that is stored.
 * The code runs in a worker, which can be ended whatever it does.
 */
import type { FromBox, Result, ToBox } from './protocol.ts'

declare const __INSIDE__: string

addEventListener('message', (e: MessageEvent<ToBox>) => {
  const port = e.ports[0]
  if (e.source !== parent || !port || !('job' in e.data)) return
  const { modules, limit } = e.data.job
  const post = (m: FromBox) => port.postMessage(m)
  const url = URL.createObjectURL(new Blob([__INSIDE__], { type: 'text/javascript' }))
  const worker = new Worker(url)
  const inner = new MessageChannel()
  const began = performance.now()
  let over = false
  let cut = false
  const end = (result: Result) => {
    if (over) return
    over = true
    clearTimeout(timer)
    worker.terminate()
    URL.revokeObjectURL(url)
    inner.port1.close()
    post({ result: cut ? { ...result, cut } : result })
  }
  const after = () => performance.now() - began
  const timer = setTimeout(() => end({ end: 'slow', ms: after() }), limit)
  port.onmessage = (m: MessageEvent<ToBox>) => { if ('stop' in m.data) end({ end: 'stopped', ms: after() }) }
  inner.port1.onmessage = (m: MessageEvent<FromBox>) => {
    if (over) return
    if ('lines' in m.data) {
      cut ||= m.data.cut === true
      post({ lines: m.data.lines })
    }
    else if ('result' in m.data) end(m.data.result)
  }
  worker.onerror = (x) => {
    x.preventDefault()
    end({ end: 'error', ms: after(), error: x.message || 'The code could not be started' })
  }
  worker.postMessage(modules, [inner.port2])
})
parent.postMessage({ ready: true } satisfies FromBox, '*')
