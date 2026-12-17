/** One edit, drawn: the new version copies a path and shares everything else. */
import { useEffect, useRef, useState } from 'react'
import { Button, cx } from '../ui/basic.tsx'

type Box = [x: number, y: number, text: string]
const OLD: Box[] = [[130, 24, 'v7'], [70, 95, ''], [200, 95, ''], [40, 170, 'The'], [115, 170, 'tide'], [190, 170, 'came'], [265, 170, 'in']]
const FRESH: Box[] = [[410, 170, 'back'], [380, 95, ''], [350, 24, 'v8']]
const OLD_LINES = ['M130 24L70 95', 'M130 24L200 95', 'M70 95L40 170', 'M70 95L115 170', 'M200 95L190 170', 'M200 95L265 170']
/** Each belongs to the new box it starts from. */
const FRESH_LINES = ['', 'M380 95L410 170M380 95L190 170', 'M350 24L380 95M350 24L70 95']

export function Sharing() {
  const box = useRef<HTMLDivElement>(null)
  /** How often it has played. The first time is when it comes into view. */
  const [played, play] = useState(0)
  useEffect(() => {
    const o = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return
      play(1)
      o.disconnect()
    }, { threshold: 0.6 })
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const label = ([x, y, text]: Box, fresh: boolean) => (
    <g key={`${x},${y}`}>
      <rect x={x - 30} y={y - 14} width={60} height={28} rx={5} fill={fresh ? 'var(--line-1)' : 'var(--sheet)'} stroke={fresh ? 'var(--line-1)' : 'var(--control)'} strokeWidth={1.5} />
      <text x={x} y={y + 5} textAnchor="middle" fontSize={14} fill={fresh ? 'var(--on)' : 'var(--ink)'}>{text}</text>
    </g>
  )
  return (
    <div ref={box}>
      <svg key={played} viewBox="0 0 450 196" role="img" aria-label="The trees of versions 7 and 8. Changing the last word made three new nodes. Version 8 shares the other four with version 7." className="w-full">
        {OLD_LINES.map((d) => <path key={d} d={d} stroke="var(--control)" strokeWidth={1.5} />)}
        {FRESH.map((b, i) => (
          <g key={b[2] || 'middle'} className={cx(played > 0 && 'grow')} style={{ animationDelay: `${0.4 + i * 0.55}s` }}>
            {FRESH_LINES[i] && <path d={FRESH_LINES[i]} stroke="var(--line-1)" strokeWidth={2.5} />}
            {label(b, true)}
          </g>
        ))}
        {OLD.map((b) => label(b, false))}
      </svg>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-soft">
        <span className="flex items-center gap-2"><span className="size-3.5 rounded-[3px] border-[1.5px] border-control bg-sheet" />Shared, stored once</span>
        <span className="flex items-center gap-2"><span className="size-3.5 rounded-[3px] bg-action" />New in version 8</span>
        <Button className="ml-auto" onClick={() => play(played + 1)}>Show again</Button>
      </div>
    </div>
  )
}
