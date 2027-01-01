/** One list of actions, used by the palette, the shortcuts and the tooltips. */
export interface Command {
  id: string
  title: string
  keys?: Keys
  enabled(): boolean
  run(): void
}

export interface Keys { pc: string; mac: string }

export const KEYS = {
  finder: { pc: 'Ctrl K', mac: '⌘ K' },
  undo: { pc: 'Ctrl Z', mac: '⌘ Z' },
  redo: { pc: 'Ctrl Shift Z', mac: '⌘ Shift Z' },
  redoToo: { pc: 'Ctrl Y', mac: '⌘ Y' },
  save: { pc: 'Ctrl S', mac: '⌘ S' },
  find: { pc: 'Ctrl F', mac: '⌘ F' },
  search: { pc: 'Ctrl Shift F', mac: '⌘ Shift F' },
  side: { pc: 'Ctrl B', mac: '⌘ B' },
  split: { pc: 'Ctrl \\', mac: '⌘ \\' },
  create: { pc: 'Alt N', mac: 'Ctrl N' },
  close: { pc: 'Alt W', mac: 'Ctrl W' },
  next: { pc: 'Alt ]', mac: 'Ctrl ]' },
  previous: { pc: 'Alt [', mac: 'Ctrl [' },
  back: { pc: 'Alt ,', mac: 'Ctrl ,' },
  forward: { pc: 'Alt .', mac: 'Ctrl .' },
  snapshot: { pc: 'Alt K', mac: 'Ctrl Shift K' },
  compare: { pc: 'Alt C', mac: 'Ctrl C' },
  history: { pc: 'Alt H', mac: 'Ctrl H' },
  timeline: { pc: 'Alt M', mac: 'Ctrl M' },
  run: { pc: 'Ctrl Enter', mac: '⌘ Enter' },
  studio: { pc: 'Alt S', mac: 'Ctrl S' },
} satisfies Record<string, Keys>

export const isMac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform)
/** The keys as the interface writes them. */
export const keysFor = (k: Keys, mac = isMac) => (mac ? k.mac : k.pc).replace('ArrowUp', '↑').replace('ArrowDown', '↓')

type KeyEvent = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>

export function matches(e: KeyEvent, keys: Keys, mac = isMac): boolean {
  const parts = (mac ? keys.mac : keys.pc).split(' ')
  const key = parts.pop()!.toLowerCase()
  const want = (m: string) => parts.includes(m)
  if (e.ctrlKey !== want('Ctrl') || e.altKey !== want('Alt') || e.shiftKey !== want('Shift') || e.metaKey !== want('⌘')) return false
  if (e.key.toLowerCase() === key) return true
  // With Alt, or on a Hindi or other non-Latin layout, `key` is another character: use the key's place.
  if (/^[\x20-\x7e]$/.test(e.key) && !e.altKey && !e.shiftKey) return false
  return e.code === ({ ',': 'Comma', '.': 'Period' }[key] ?? `Key${key.toUpperCase()}`)
}
