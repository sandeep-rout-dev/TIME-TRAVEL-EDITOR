import { LineStory } from '@rootline/core'
import { useEffect, useState } from 'react'
import type { Steps } from '../timeline/steps.ts'
import { pointsOf } from './lines.ts'

const SLICE = 8

/** `count` places spread evenly over a list, with the first and the last. */
export const spread = (length: number, count: number) => (length <= count ? Array.from({ length }, (_, i) => i) : Array.from({ length: count }, (_, i) => Math.round((i * (length - 1)) / (count - 1))))

/** Follows the lines of a file up to an entry, between frames. Null until it is done, 'failed' if it can't be done. */
export interface Told { story: LineStory; points: ReturnType<typeof pointsOf>; file: number }

export function useStory(steps: Steps, file: number | null, tip: number, pictures: number): Told | 'failed' | null {
  const [told, tell] = useState<Told | 'failed' | null>(null)
  useEffect(() => {
    if (file === null) return tell(null)
    const points = pointsOf(steps, file, tip)
    const story = new LineStory(steps.project.history(file), points, spread(points.length, pictures))
    let timer: ReturnType<typeof setTimeout>
    const work = () => {
      try {
        if (story.advance(performance.now() + SLICE)) tell({ story, points, file })
        else timer = setTimeout(work, 0)
      } catch (e) {
        console.error(e)
        tell('failed')
      }
    }
    work()
    return () => clearTimeout(timer)
  }, [steps, file, tip, pictures])
  return told === 'failed' || told?.file === file ? told : null
}
