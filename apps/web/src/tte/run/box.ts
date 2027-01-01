/**
 * The frame that code is run in. Its page has a policy that allows no connection to anywhere, and a
 * sandbox without an origin, so the code can reach neither the network nor anything that is stored.
 * The code runs in a worker, which can be ended whatever it does.
 */
import { type FromBox, START, type ToBox } from './protocol.ts'
import { Sieve } from './sieve.ts'

declare const __INSIDE__: string

addEventListener('message', (e: MessageEvent<ToBox>) => {
  const port = e.ports[0]
  if (e.source !== parent || !port || !('job' in e.data)) return
  const { modules, limit } = e.data.job
  const post = (m: FromBox) => port.postMessage(m)
  const url = URL.createObjectURL(new Blob([__INSIDE__], { type: 'text/javascript' }))
  const worker = new Worker(url)
  const inner = new MessageChannel()
  let began = performance.now()
  let over = false
  const sieve = new Sieve()
  const end = (result: unknown) => {
    if (over) return
    over = true
    clearTimeout(timer)
    worker.terminate()
    URL.revokeObjectURL(url)
    inner.port1.close()
    post({ result: sieve.result(result) })
  }
  const after = () => performance.now() - began
  const tooLong = () => end({ end: 'slow', ms: after() })
  // The worker itself can take a while to start on a busy computer. That is not the fault of the code.
  let timer = setTimeout(tooLong, limit + START)
  port.onmessage = (m: MessageEvent<ToBox>) => { if ('stop' in m.data) end({ end: 'stopped', ms: after() }) }
  inner.port1.onmessage = (m: MessageEvent<FromBox>) => {
    if (over) return
    if ('began' in m.data) {
      clearTimeout(timer)
      began = performance.now()
      timer = setTimeout(tooLong, limit)
    } else if ('lines' in m.data) {
      const lines = sieve.take(m.data.lines)
      if (lines.length > 0) post({ lines })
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
