/** One place to reach any file and any command: Ctrl K. */
import { Command as C } from 'cmdk'
import { useRef } from 'react'
import { type Command, keysFor } from '../../features/commands.ts'
import { Dialog } from '../../ui/index.tsx'

const item = 'flex items-center justify-between gap-4 rounded-control px-3 py-2 data-[selected=true]:bg-bg'
const group = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:text-soft'

export function Finder({ open, files, commands, onFile, onClose, onCloseAutoFocus }: {
  open: boolean; files: readonly { file: number; path: string }[]; commands: readonly Command[]
  onFile(file: number): void; onClose(): void; onCloseAutoFocus(e: Event): void
}) {
  const chosen = useRef<(() => void) | null>(null)
  const choose = (act: () => void) => () => {
    chosen.current = act
    onClose()
  }
  return (
    <Dialog
      open={open} onClose={onClose} title="Files and commands" flush
      onCloseAutoFocus={(e) => {
        onCloseAutoFocus(e)
        // Only now, so a command that opens something gets the focus last.
        chosen.current?.()
        chosen.current = null
      }}
    >
      <C label="Files and commands" loop>
        <C.Input placeholder="Type the name of a file or a command" className="h-12 w-full border-y border-line bg-sheet px-4 outline-none" />
        <C.List className="max-h-[46vh] overflow-y-auto p-1.5">
          <C.Empty className="px-3 py-6 text-center text-soft">Nothing has that name.</C.Empty>
          {files.length > 0 && (
            <C.Group heading="Files" className={group}>
              {files.map((f) => <C.Item key={f.file} value={`${f.path} file${f.file}`} onSelect={choose(() => onFile(f.file))} className={`${item} font-mono text-[13px]`}>{f.path}</C.Item>)}
            </C.Group>
          )}
          <C.Group heading="Commands" className={group}>
            {commands.filter((c) => c.enabled()).map((c) => (
              <C.Item key={c.id} value={c.title} onSelect={choose(c.run)} className={item}>{c.title}{c.keys && <kbd className="shrink-0">{keysFor(c.keys)}</kbd>}</C.Item>
            ))}
          </C.Group>
        </C.List>
      </C>
    </Dialog>
  )
}
