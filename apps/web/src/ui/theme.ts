// The theme is first set by the inline script in index.html and app.html; this keeps it up to date.
export type Theme = 'system' | 'light' | 'dark'

const KEY = 'rootline:theme'
const dark = () => matchMedia('(prefers-color-scheme: dark)')

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY)
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system' // storage can be blocked
  }
}

function show(): void {
  const t = getTheme()
  document.documentElement.dataset.theme = t === 'system' ? (dark().matches ? 'dark' : 'light') : t
}

export function setTheme(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, theme)
  } catch { /* the choice then lasts only for this visit */ }
  show()
  if (theme !== 'system') document.documentElement.dataset.theme = theme
}

/** Follows changes to the system theme and to the choice made in other tabs. */
export function watchTheme(): void {
  show()
  dark().addEventListener('change', show)
  addEventListener('storage', (e) => { if (e.key === KEY) show() })
}
