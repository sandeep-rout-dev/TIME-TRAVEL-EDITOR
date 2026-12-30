/** "Turning back": the bar of the T is the timeline, its stem bends into an arrow to the past. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="2 5 28 28" fill="none" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
      <path d="M4 9h24M19 9v7a8 8 0 0 1-8 8H8" stroke="var(--track)" />
      <path d="m12 19-5 5 5 5" stroke="var(--time)" />
    </svg>
  )
}
