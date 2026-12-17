import { lazy, Suspense, useEffect, useRef, useState } from 'react'

const Live = lazy(() => import('./DemoLive.tsx'))

/** Space for the live editor, whose code is loaded only when a visitor reaches it. */
export function Demo() {
  const box = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true) })
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const waiting = <p className="flex h-full items-center justify-center p-6 text-soft">The live editor appears here.</p>
  return (
    <section ref={box} aria-label="Live editor" className="h-[34rem] overflow-hidden rounded-panel border border-line bg-sheet">
      {near ? <Suspense fallback={waiting}><Live /></Suspense> : waiting}
    </section>
  )
}
