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
  palette: { pc: 'Ctrl K', mac: '⌘ K' },
  undo: { pc: 'Ctrl Z', mac: '⌘ Z' },
  redo: { pc: 'Ctrl Shift Z', mac: '⌘ Shift Z' },
  back: { pc: 'Alt ,', mac: 'Ctrl ,' },
  forward: { pc: 'Alt .', mac: 'Ctrl .' },
  bookmark: { pc: 'Alt K', mac: 'Ctrl Shift K' },
  map: { pc: 'Alt M', mac: 'Ctrl M' },
} satisfies Record<string, Keys>

export const isMac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform)
export const keysFor = (k: Keys, mac = isMac) => (mac ? k.mac : k.pc)

type KeyEvent = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>

export function matches(e: KeyEvent, keys: Keys, mac = isMac): boolean {
  const parts = keysFor(keys, mac).split(' ')
  const key = parts.pop()!.toLowerCase()
  const want = (m: string) => parts.includes(m)
  if (e.ctrlKey !== want('Ctrl') || e.altKey !== want('Alt') || e.shiftKey !== want('Shift') || e.metaKey !== want('⌘')) return false
  if (e.key.toLowerCase() === key) return true
  // With Alt, or on a Hindi or other non-Latin layout, `key` is another character: use the key's place.
  if (/^[\x20-\x7e]$/.test(e.key) && !e.altKey && !e.shiftKey) return false
  return e.code === ({ ',': 'Comma', '.': 'Period' }[key] ?? `Key${key.toUpperCase()}`)
}
