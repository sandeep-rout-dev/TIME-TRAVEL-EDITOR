import { Command as C } from 'cmdk'
import { Dialog } from '../ui/index.tsx'
import { type Command, keysFor } from './commands.ts'

export function Palette({ open, commands, onClose, onCloseAutoFocus }: {
  open: boolean; commands: readonly Command[]; onClose(): void; onCloseAutoFocus(e: Event): void
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Commands" className="palette p-0" onCloseAutoFocus={onCloseAutoFocus}>
      <C label="Commands" loop>
        <C.Input placeholder="What do you want to do?" className="h-12 w-full border-y border-line bg-sheet px-4 outline-none" />
        <C.List className="max-h-[46vh] overflow-y-auto p-1.5">
          <C.Empty className="px-3 py-6 text-center text-soft">No command matches.</C.Empty>
          {commands.filter((c) => c.enabled()).map((c) => (
            <C.Item
              key={c.id} value={c.title} onSelect={() => { onClose(); setTimeout(c.run, 0) }}
              className="flex items-center justify-between gap-4 rounded-control px-3 py-2 data-[selected=true]:bg-bg"
            >
              {c.title}
              {c.keys && <kbd className="shrink-0 font-sans text-sm text-soft">{keysFor(c.keys)}</kbd>}
            </C.Item>
          ))}
        </C.List>
      </C>
    </Dialog>
  )
}
