import { useState } from 'react'
import { Dialog, Input } from '../../ui/index.tsx'

export function NameDialog({ title, label, value, note, onSave, onClose }: { title: string; label: string; value: string; note?: string | undefined; onSave(v: string): void; onClose(): void }) {
  const [text, setText] = useState(value)
  return (
    <Dialog open onClose={onClose} title={title}>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); onSave(text.trim()); onClose() }}>
        <Input aria-label={label} value={text} maxLength={60} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
        {note && <p className="mt-2 text-soft">{note}</p>}
        <div className="mt-4 flex justify-end gap-2"><button type="button" className="b" onClick={onClose}>Cancel</button><button type="submit" className="b main">Save</button></div>
      </form>
    </Dialog>
  )
}
