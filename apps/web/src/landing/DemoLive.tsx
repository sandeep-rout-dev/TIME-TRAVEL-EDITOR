/** The real editor on the real engine. Nothing is stored unless the visitor asks for it. */
import { useMemo, useState, useSyncExternalStore } from 'react'
import { Editor } from '../editor/Editor.tsx'
import type { EditorLink } from '../editor/link.ts'
import { storage, storeNew } from '../engine/app.ts'
import { MemorySession } from '../engine/memory.ts'
import { KEYS, matches } from '../features/commands.ts'
import { buildSample, SAMPLE_TITLE } from '../features/sample.ts'
import { LineMap } from '../map/LineMap.tsx'
import { Button, TipProvider } from '../ui/index.tsx'

export default function DemoLive() {
  const [session] = useState(() => new MemorySession(buildSample()))
  const view = useSyncExternalStore(session.subscribe, session.getView)
  const [link, setLink] = useState<EditorLink | null>(null)
  const [shown, setShown] = useState(session.history.head.id)
  const [problem, setProblem] = useState('')
  const [keeping, setKeeping] = useState(false)
  const h = session.history
  const target = useMemo(() => ({
    preview: (v: number) => link?.preview(v),
    land: (v: number) => link?.land(v),
    cancelPreview: () => link?.cancelPreview(),
    focus: () => {}, // clicking the map must not scroll the page to the text
  }), [link])
  const keep = async () => {
    setKeeping(true)
    setProblem('')
    try {
      location.assign(`/app/${await storeNew(storage(), SAMPLE_TITLE, h)}`)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
      setKeeping(false)
    }
  }

  return (
    <TipProvider>
      <div
        className="flex h-full flex-col" style={{ '--text-size': '18px' } as React.CSSProperties}
        onKeyDown={(e) => {
          const act = matches(e, KEYS.undo) ? () => link?.undo() : matches(e, KEYS.redo) ? () => link?.redo() : null
          if (!act) return
          e.preventDefault()
          act()
        }}
      >
        <div className="demo min-h-0 flex-1"><Editor session={session} phase="ready" early="" autoFocus={false} onLink={setLink} onShown={setShown} /></div>
        <div className="h-52 border-t border-line bg-bg">
          {link && <LineMap history={h} revision={view.revision} shown={shown} target={target} inPage actions={<Button className="mr-2" disabled={keeping} onClick={() => void keep()}>Keep this</Button>} />}
        </div>
        {problem && <p role="alert" className="bg-del px-4 py-2">Could not keep it: {problem}.</p>}
      </div>
    </TipProvider>
  )
}
