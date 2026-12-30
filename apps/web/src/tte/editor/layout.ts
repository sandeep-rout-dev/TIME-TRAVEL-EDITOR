/** Which files are open where. Up to two panes, each with its tabs. Never changed in place. */
export interface Pane { readonly tabs: readonly number[]; readonly active: number | null }
export interface Layout { readonly panes: readonly Pane[]; readonly focused: number }

export const start: Layout = { panes: [{ tabs: [], active: null }], focused: 0 }

const withPane = (l: Layout, i: number, pane: Pane): Layout => ({ ...l, panes: l.panes.map((p, k) => (k === i ? pane : p)) })

/** Shows a file in a pane, by its tab or in a new one beside the active tab. */
export function open(l: Layout, file: number, pane = l.focused): Layout {
  const p = l.panes[pane]!
  if (p.active === file && l.focused === pane) return l
  const at = p.active === null ? p.tabs.length : p.tabs.indexOf(p.active) + 1
  return { ...withPane(l, pane, { tabs: p.tabs.includes(file) ? p.tabs : p.tabs.toSpliced(at, 0, file), active: file }), focused: pane }
}

/** A second pane goes away with its last tab. */
export function close(l: Layout, pane: number, file: number): Layout {
  const p = l.panes[pane]!
  const at = p.tabs.indexOf(file)
  if (at === -1) return l
  const tabs = p.tabs.toSpliced(at, 1)
  if (tabs.length === 0 && l.panes.length > 1) return { panes: l.panes.toSpliced(pane, 1), focused: 0 }
  return withPane(l, pane, { tabs, active: p.active === file ? tabs[Math.min(at, tabs.length - 1)] ?? null : p.active })
}

export function split(l: Layout): Layout {
  const { active } = l.panes[l.focused]!
  if (l.panes.length > 1 || active === null) return l
  return { panes: [...l.panes, { tabs: [active], active }], focused: 1 }
}

export function merge(l: Layout): Layout {
  if (l.panes.length === 1) return l
  return { panes: [{ tabs: [...new Set(l.panes.flatMap((p) => p.tabs))], active: l.panes[l.focused]!.active }], focused: 0 }
}

export const focus = (l: Layout, pane: number): Layout => (l.focused === pane || !l.panes[pane] ? l : { ...l, focused: pane })

/** The next or previous tab of the focused pane. */
export function step(l: Layout, by: 1 | -1): Layout {
  const { tabs, active } = l.panes[l.focused]!
  if (active === null) return l
  return open(l, tabs[(tabs.indexOf(active) + by + tabs.length) % tabs.length]!)
}

/** Reads a stored layout. Null if nothing in it can be used. */
export function parse(raw: string | null, exists: ReadonlySet<number>): Layout | null {
  let data: unknown
  try {
    data = JSON.parse(raw ?? 'null')
  } catch {
    return null
  }
  const stored = (data as { panes?: unknown } | null)?.panes
  if (!Array.isArray(stored)) return null
  const panes = (stored as unknown[]).slice(0, 2).map((p): Pane => {
    const { tabs, active } = Object(p) as { tabs?: unknown; active?: unknown }
    const good = Array.isArray(tabs) ? [...new Set(tabs as unknown[])].filter((t): t is number => exists.has(t as number)) : []
    return { tabs: good, active: good.includes(active as number) ? active as number : good[0] ?? null }
  })
  const kept = panes.filter((p) => p.tabs.length > 0)
  if (kept.length === 0) return null
  const focused = panes[(data as { focused: number }).focused]
  return { panes: kept, focused: Math.max(0, kept.indexOf(focused!)) }
}
