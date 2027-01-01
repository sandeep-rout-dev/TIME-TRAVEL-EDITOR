import { useSyncExternalStore } from 'react'

export interface Settings {
  /** Pixels. */
  codeSize: number
  wrap: boolean
  /** A pause in typing longer than this starts a new version. Seconds. */
  pause: number
  /** Width of the side panel, in pixels. */
  side: number
  /** Null until the user chooses: narrow screens start with the panel closed. */
  sideOpen: boolean | null
  /** The history panel on the right. Null until the user chooses: only wide screens start with it. */
  infoOpen: boolean | null
  info: number
  timeOpen: boolean
  /** Height of the output, in pixels. */
  out: number
  /** The left pane's share of the editor, in percent. */
  share: number
}

export const LIMITS = { codeSize: [12, 20], pause: [0.5, 5], side: [168, 420], info: [220, 460], share: [20, 80], out: [96, 520] } as const
const DEFAULTS: Settings = { codeSize: 14, wrap: false, pause: 1, side: 216, sideOpen: null, infoOpen: null, info: 272, timeOpen: true, share: 50, out: 210 }
const KEY = 'tte:settings'

/** Stored settings may be old or edited by hand, so each value is checked. */
export function parseSettings(raw: string | null): Settings {
  let s: Partial<Record<keyof Settings, unknown>> = {}
  try {
    s = Object(JSON.parse(raw ?? '{}'))
  } catch { /* use the defaults */ }
  const number = (k: keyof typeof LIMITS) => {
    const [lo, hi] = LIMITS[k]
    return typeof s[k] === 'number' && s[k] >= lo && s[k] <= hi ? s[k] : DEFAULTS[k]
  }
  return { codeSize: number('codeSize'), wrap: s.wrap === true, pause: number('pause'), side: number('side'), sideOpen: typeof s.sideOpen === 'boolean' ? s.sideOpen : null, infoOpen: typeof s.infoOpen === 'boolean' ? s.infoOpen : null, info: number('info'), timeOpen: s.timeOpen !== false, share: number('share'), out: number('out') }
}

let current: Settings | undefined
const listeners = new Set<() => void>()

export function getSettings(): Settings {
  if (!current) {
    try {
      current = parseSettings(localStorage.getItem(KEY))
    } catch {
      current = DEFAULTS
    }
  }
  return current
}

export function changeSettings(change: Partial<Settings>): void {
  current = { ...getSettings(), ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch { /* lasts for this visit */ }
  for (const fn of listeners) fn()
}

export const useSettings = () => useSyncExternalStore((fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}, getSettings)
