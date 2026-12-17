import { useState, useSyncExternalStore } from 'react'
import { saveAll } from '../engine/open.ts'
import { Button } from '../ui/basic.tsx'
import { getUpdate, onUpdate, switchNow } from './register.ts'

export function UpdateNotice() {
  const update = useSyncExternalStore(onUpdate, getUpdate)
  const [blocked, setBlocked] = useState(false)
  const [later, setLater] = useState(false)
  if (update === 'none' || later) return null
  const reload = async () => {
    if (await saveAll()) switchNow()
    else setBlocked(true)
  }
  return (
    <div role="status" className="fixed right-4 bottom-4 z-30 flex max-w-[min(92vw,26rem)] flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-control bg-sheet p-3 shadow-float pop">
      <span className="min-w-0 flex-1 basis-48">A new version of Rootline is ready.{blocked && <> <strong className="font-semibold">Some writing is not saved yet, so this has to wait.</strong></>}</span>
      <span className="flex gap-2"><Button onClick={() => setLater(true)}>Later</Button><Button kind="primary" onClick={() => void reload()}>Reload</Button></span>
    </div>
  )
}
