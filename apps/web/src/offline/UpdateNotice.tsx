import { useState, useSyncExternalStore } from 'react'
import { isUnfinished, saveAll } from '../engine/registry.ts'
import { getUpdate, onUpdate, switchNow, type Update } from './register.ts'

export function UpdateNotice({ name }: { name: string }) {
  const update = useSyncExternalStore(onUpdate, getUpdate)
  const [blocked, setBlocked] = useState('')
  const [later, setLater] = useState<Update | null>(null)
  if (update.kind === 'none' || update === later) return null
  const reload = async () => {
    if (isUnfinished()) setBlocked('Finish or cancel the merge first.')
    else if (await saveAll()) switchNow()
    else setBlocked('Some work is not saved yet, so this has to wait.')
  }
  return (
    <div role="status" className="fixed right-4 bottom-4 z-30 flex max-w-[min(92vw,26rem)] flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-control bg-sheet p-3 shadow-float pop">
      <span className="min-w-0 flex-1 basis-48">A new version of {name} is ready.{blocked && <> <strong className="font-semibold">{blocked}</strong></>}</span>
      <span className="flex gap-2"><button type="button" className="b small" onClick={() => setLater(update)}>Later</button><button type="button" className="b small main" onClick={() => void reload()}>Reload</button></span>
    </div>
  )
}
