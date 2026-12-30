import { Component, lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { FIRST_FILE } from './facts.ts'

/** Keeps a demo that cannot be loaded from taking the whole page with it. */
class Catch extends Component<{ instead: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override render() { return this.state.failed ? this.props.instead : this.props.children }
}

/** Space for the live editor, whose code is loaded after the page is there. */
export function Demo() {
  const box = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // A new one each time: React remembers a failed load, and so does the browser unless the address differs.
  const Live = useMemo(() => lazy(() => (attempt === 0 ? import('./DemoLive.tsx') : again(attempt))), [attempt])
  useEffect(() => {
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true) })
    const start = () => o.observe(box.current!)
    // The page itself comes first. On a phone the editor even waits for the first touch or
    // scroll: its code would keep a slow one busy just when the visitor wants to begin.
    const begins = ['pointerdown', 'touchstart', 'scroll', 'keydown'] as const
    for (const e of begins) addEventListener(e, start, { once: true, passive: true })
    const idle = 'requestIdleCallback' in window
    const soon = !matchMedia('(min-width: 768px)').matches ? 0 : idle ? requestIdleCallback(start, { timeout: 1500 }) : Number(setTimeout(start, 200))
    return () => {
      for (const e of begins) removeEventListener(e, start)
      if (idle) cancelIdleCallback(soon)
      else clearTimeout(soon)
      o.disconnect()
    }
  }, [])
  const waiting = (
    <div className="still">
      <p>{FIRST_FILE.path}</p>
      <ol aria-label={`The code of ${FIRST_FILE.path}`}>{FIRST_FILE.lines.map((l, i) => <li key={i}><code>{l || ' '}</code></li>)}</ol>
    </div>
  )
  const failed = (
    <div role="alert" className="blank">
      <p>The live editor could not be loaded. Check your connection.</p>
      <button type="button" className="b" onClick={() => setAttempt(attempt + 1)}>Try again</button>
    </div>
  )
  return (
    <section ref={box} id="demo" aria-label="Live editor" className="stage">
      {near ? <Catch key={attempt} instead={failed}><Suspense fallback={waiting}><Live /></Suspense></Catch> : waiting}
    </section>
  )
}

const again = (_attempt: number) => import('./DemoLive.tsx')
