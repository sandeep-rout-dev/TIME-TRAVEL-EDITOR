import { useSyncExternalStore } from 'react'

// The theme is first set by the inline script in app.html and index.html; this keeps it up to date.
export const THEMES = [
  ['dark', 'Midnight Violet'], ['space', 'Deep Space'], ['cyber', 'Cyber Cyan'], ['carbon', 'Carbon Black'],
  ['forest', 'Forest Night'], ['solar', 'Solar Amber'], ['ocean', 'Ocean Depth'], ['light', 'Arctic Light'],
] as const
export type Shown = (typeof THEMES)[number][0]
export type Theme = Shown | 'system'

const KEY = 'tte:theme'
/** The dark theme to come back to, after the light one. */
const DARK = 'tte:dark'
const isShown = (t: string | null): t is Shown => THEMES.some(([k]) => k === t)
const system = () => matchMedia('(prefers-color-scheme: dark)')

/** Dark unless something else was chosen. */
export const themeFrom = (stored: string | null, systemIsDark: boolean): Shown =>
  isShown(stored) ? stored : stored === 'system' && !systemIsDark ? 'light' : 'dark'

function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null // storage can be blocked
  }
}

export function getTheme(): Theme {
  const t = stored()
  return t === 'system' || isShown(t) ? t : 'dark'
}

const show = (t = stored()) => { document.documentElement.dataset.theme = themeFrom(t, system().matches) }

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme)
    if (theme !== 'light' && theme !== 'system') localStorage.setItem(DARK, theme)
  } catch { /* the choice then lasts only for this visit */ }
  show(theme)
}

/** Between light and the dark theme that was used last. */
export function switchTheme(): void {
  if (document.documentElement.dataset.theme !== 'light') return setTheme('light')
  let dark: string | null = null
  try {
    dark = localStorage.getItem(DARK)
  } catch { /* then the first one */ }
  setTheme(isShown(dark) ? dark : 'dark')
}

/** Follows changes to the system theme and to the choice made in other tabs. */
export function watchTheme(): void {
  show()
  system().addEventListener('change', () => show())
  addEventListener('storage', (e) => { if (e.key === KEY) show() })
}

/** For drawings that need the colours themselves. */
export const useTheme = () => useSyncExternalStore((fn) => {
  const seen = new MutationObserver(fn)
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => seen.disconnect()
}, () => document.documentElement.dataset.theme)
