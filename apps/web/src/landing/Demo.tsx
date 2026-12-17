import { Component, lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../ui/basic.tsx'

/** Keeps a demo that cannot be loaded from taking the whole page with it. */
class Catch extends Component<{ instead: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override render() { return this.state.failed ? this.props.instead : this.props.children }
}

/** Space for the live editor, whose code is loaded only when a visitor reaches it. */
export function Demo() {
  const box = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // A new one each time: React remembers a failed load, and so does the browser unless the address differs.
  const Live = useMemo(() => lazy(() => (attempt === 0 ? import('./DemoLive.tsx') : again(attempt))), [attempt])
  useEffect(() => {
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true) })
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const waiting = <p className="flex h-full items-center justify-center p-6 text-soft">The live editor appears here.</p>
  const failed = (
    <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <p>The live editor could not be loaded. Check your connection.</p>
      <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
    </div>
  )
  return (
    <section ref={box} aria-label="Live editor" className="h-[34rem] overflow-hidden rounded-panel border border-line bg-sheet">
      {near ? <Catch key={attempt} instead={failed}><Suspense fallback={waiting}><Live /></Suspense></Catch> : waiting}
    </section>
  )
}

const again = (_attempt: number) => import('./DemoLive.tsx')
