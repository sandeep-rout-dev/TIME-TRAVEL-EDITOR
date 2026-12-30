import { useCallback, useEffect, useRef, useState } from 'react'
import type { Steps } from './steps.ts'

export const SPEEDS = [1, 2, 4, 0.5] as const

/** Plays the history from the moment shown, or from the start when there is nothing ahead. */
export function usePlayer(steps: Steps, shown: number, look: (entry: number) => void) {
  const [playing, setPlaying] = useState<0 | 1 | -1>(0)
  const [speed, setSpeed] = useState<number>(1)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const now = useRef({ steps, shown, look, speed })
  now.current = { steps, shown, look, speed }

  const play = useCallback((direction: 0 | 1 | -1) => {
    clearTimeout(timer.current)
    setPlaying(direction)
    if (direction === 0) return
    const { steps, shown, look } = now.current
    let route = steps.route(shown, direction)
    if (route.length === 0 && direction > 0) {
      look(0)
      route = steps.route(0, 1)
    }
    let i = 0
    const next = () => {
      const r = route[i++]
      if (!r) return setPlaying(0)
      timer.current = setTimeout(() => {
        now.current.look(r.id)
        next()
      }, r.wait / now.current.speed)
    }
    next()
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return { playing, play, speed, faster: () => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s as 1) + 1) % SPEEDS.length]!) }
}
