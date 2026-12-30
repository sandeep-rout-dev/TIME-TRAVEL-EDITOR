import { Component, lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react'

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
    // The page itself comes first: its text, its font and its picture.
    const start = () => o.observe(box.current!)
    const wait = 'requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 200)
    return () => {
      if ('cancelIdleCallback' in window) cancelIdleCallback(wait as number)
      clearTimeout(wait)
      o.disconnect()
    }
  }, [])
  const waiting = <p className="blank">The live editor appears here.</p>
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
