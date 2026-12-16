import { useSyncExternalStore } from 'react'

export interface Settings {
  /** Pixels. */
  textSize: number
  /** A pause in typing longer than this starts a new version. Seconds. */
  pause: number
  mapHeight: number
  /** Null until the user chooses: narrow screens start with the map closed. */
  mapOpen: boolean | null
  /** Whether words show their age. */
  ages: boolean
}

export const LIMITS = { textSize: [16, 22], pause: [0.5, 5], mapHeight: [120, 360] } as const
const DEFAULTS: Settings = { textSize: 19, pause: 1, mapHeight: 200, mapOpen: null, ages: false }
const KEY = 'rootline:settings'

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
  return { textSize: number('textSize'), pause: number('pause'), mapHeight: number('mapHeight'), mapOpen: typeof s.mapOpen === 'boolean' ? s.mapOpen : null, ages: s.ages === true }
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
