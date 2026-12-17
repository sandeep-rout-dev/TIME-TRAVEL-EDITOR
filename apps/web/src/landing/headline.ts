/** The headline's own small history. */
export const DRAFTS = [
  { name: 'First draft', text: 'A text editor with history.' },
  { name: 'Second draft', text: 'A text editor that remembers.' },
  { name: 'Third draft', text: 'Nothing you write is lost.' },
  { name: 'Now', text: 'Every draft is still here.' },
] as const

/** `moving`: still travelling by itself. */
export interface HeadlineState { at: number; moving: boolean }

const LAST = DRAFTS.length - 1
export const START: HeadlineState = { at: LAST, moving: true }

/** By itself it goes back to the first draft and returns, once. A visitor's choice ends that. */
export function nextDraft(s: HeadlineState, event: 'tick' | { pick: number }): HeadlineState {
  if (event !== 'tick') return { at: Math.min(LAST, Math.max(0, event.pick)), moving: false }
  if (!s.moving) return s
  return s.at === 0 ? { at: LAST, moving: false } : { at: s.at - 1, moving: true }
}
