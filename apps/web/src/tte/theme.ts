import { useSyncExternalStore } from 'react'

// The theme is first set by the inline script in tte.html; this keeps it up to date.
export type Theme = 'dark' | 'light' | 'system'

const KEY = 'tte:theme'
const system = () => matchMedia('(prefers-color-scheme: dark)')

/** Dark unless something else was chosen. */
export const themeFrom = (stored: string | null, systemIsDark: boolean): 'dark' | 'light' =>
  stored === 'light' || (stored === 'system' && !systemIsDark) ? 'light' : 'dark'

function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null // storage can be blocked
  }
}

export function getTheme(): Theme {
  const t = stored()
  return t === 'light' || t === 'system' ? t : 'dark'
}

const show = (t = stored()) => { document.documentElement.dataset.theme = themeFrom(t, system().matches) }

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme)
  } catch { /* the choice then lasts only for this visit */ }
  show(theme)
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
