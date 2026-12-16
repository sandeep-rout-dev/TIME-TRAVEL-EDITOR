import { type RefObject, useEffect, useRef, useState } from 'react'

const BATCH = 200

/**
 * Draws a long list 200 items at a time as it is scrolled. `of` is what the list belongs to:
 * a different one starts from the top. Put `end` after the items.
 */
export function useBatches(box: RefObject<HTMLElement | null>, total: number, of: unknown) {
  const [state, set] = useState({ of, limit: BATCH })
  const limit = state.of === of ? state.limit : BATCH
  const end = useRef<HTMLDivElement>(null)
  const hasMore = total > limit
  useEffect(() => {
    if (!hasMore) return
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) set({ of, limit: limit + BATCH }) }, { root: box.current, rootMargin: '600px' })
    o.observe(end.current!)
    return () => o.disconnect()
  }, [box, hasMore, limit, of])
  /** Makes sure item `i` is drawn. */
  const ensure = (i: number) => { if (i >= limit) set({ of, limit: i + BATCH }) }
  return { limit, end, ensure }
}
