import { LineStory } from '@rootline/core'
import { useEffect, useState } from 'react'
import type { Steps } from '../timeline/steps.ts'
import { pointsOf } from './lines.ts'

const SLICE = 8

/** `count` places spread evenly over a list, with the first and the last. */
export const spread = (length: number, count: number) => (length <= count ? Array.from({ length }, (_, i) => i) : Array.from({ length: count }, (_, i) => Math.round((i * (length - 1)) / (count - 1))))

/** Follows the lines of a file up to an entry, between frames. Null until it is done. */
export function useStory(steps: Steps, file: number | null, tip: number, pictures: number): { story: LineStory; points: ReturnType<typeof pointsOf>; file: number } | null {
  const [told, tell] = useState<ReturnType<typeof useStory>>(null)
  useEffect(() => {
    if (file === null) return tell(null)
    const points = pointsOf(steps, file, tip)
    const story = new LineStory(steps.project.history(file), points, spread(points.length, pictures))
    let timer: ReturnType<typeof setTimeout>
    const work = () => {
      if (story.advance(performance.now() + SLICE)) tell({ story, points, file })
      else timer = setTimeout(work, 0)
    }
    work()
    return () => clearTimeout(timer)
  }, [steps, file, tip, pictures])
  return told?.file === file ? told : null
}
