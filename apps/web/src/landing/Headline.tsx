/** The headline is the first demo: choose an earlier draft on its map, and it goes back to it. */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useReducer, useRef } from 'react'
import { cx } from '../ui/basic.tsx'
import { DRAFTS, nextDraft, START } from './headline.ts'

const FIRST_WAIT = 1200
const STEP = 700
/** Where the stops are, in percent of the map's width. */
const PLACES = [4, 29, 54, 79]
const LAST = DRAFTS.length - 1

export function Headline({ children }: { children: ReactNode }) {
  const [{ at, moving }, send] = useReducer(nextDraft, START)
  const map = useRef<HTMLDivElement>(null)
  const first = useRef(true)

  useEffect(() => {
    if (!moving || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setTimeout(() => {
      first.current = false
      send('tick')
    }, first.current ? FIRST_WAIT : STEP)
    return () => clearTimeout(t)
  }, [at, moving])

  /** Where a finger came down. It may be about to scroll the page, so it chooses nothing yet. */
  const finger = useRef<{ x: number; y: number; sideways: boolean } | null>(null)
  const onMove = (e: PointerEvent) => {
    const f = finger.current
    if (e.pointerType === 'touch' && f && !f.sideways) {
      const [dx, dy] = [Math.abs(e.clientX - f.x), Math.abs(e.clientY - f.y)]
      if (dx < 8 || dx < dy) return
      f.sideways = true
    }
    follow(e)
  }
  const onDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.pointerType === 'touch') finger.current = { x: e.clientX, y: e.clientY, sideways: false }
    else follow(e)
  }
  const onUp = (e: PointerEvent) => {
    if (finger.current) follow(e) // a tap, or the end of a sideways drag
    finger.current = null
  }
  const follow = (e: PointerEvent) => {
    const b = map.current!.getBoundingClientRect()
    const x = ((e.clientX - b.left) / b.width) * 100
    const pick = PLACES.reduce((best, p, i) => (Math.abs(p - x) < Math.abs(PLACES[best]! - x) ? i : best), 0)
    if (pick !== at || moving) send({ pick })
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const pick = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: LAST }[e.key]
    if (pick === undefined || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    send({ pick })
  }

  return (
    <>
      <div className="mx-auto max-w-6xl px-5 pt-8 sm:pt-14">
        <h1 className="text-[clamp(2.3rem,7vw,5rem)] leading-[1.04] font-extrabold tracking-[-0.03em]">
          <span className="sr-only">{DRAFTS[LAST]!.text}</span>
          {/* Every draft takes up its space, so a longer one never pushes the page down. */}
          <span aria-hidden="true" className="grid">
            {DRAFTS.map((d, i) => <span key={d.name} data-testid={i === at ? 'headline' : undefined} className={cx('[grid-area:1/1]', i !== at && 'invisible')}>{d.text}</span>)}
          </span>
        </h1>
        {children}
      </div>
      <div
        ref={map} role="slider" tabIndex={0} aria-label="Drafts of this headline" aria-valuemin={1} aria-valuemax={DRAFTS.length} aria-valuenow={at + 1} aria-valuetext={`${DRAFTS[at]!.name}: ${DRAFTS[at]!.text}`}
        className="relative mt-8 h-44 cursor-grab touch-pan-y select-none active:cursor-grabbing sm:mt-10 sm:h-52 -outline-offset-2"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { finger.current = null }} onKeyDown={onKeyDown}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full" fill="none" strokeWidth="11" strokeLinejoin="round">
          <path vectorEffect="non-scaling-stroke" stroke="var(--line-3)" d="M54 68h2l4 24H100" />
          <path vectorEffect="non-scaling-stroke" stroke="var(--line-2)" d="M29 36h2l6 32H100" />
          <path vectorEffect="non-scaling-stroke" stroke="var(--line-1)" d="M0 36H100" />
        </svg>
        {DRAFTS.map((d, i) => (
          <span key={d.name} aria-hidden="true" className="absolute top-[36%]" style={{ left: `${PLACES[i]}%` }}>
            <span className={cx('absolute bottom-6 -left-3 text-xs whitespace-nowrap sm:bottom-8 sm:text-[17px]', i === at ? 'font-bold' : 'text-soft')}>{d.name}</span>
            <span className={cx('absolute -translate-1/2 rounded-full border-[4px]', i === at ? 'size-9 border-sheet bg-ink sm:size-10' : 'size-5 border-ink bg-sheet sm:size-6')} />
          </span>
        ))}
      </div>
    </>
  )
}
