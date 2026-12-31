/** The real editor on the real engine, with the recorded sample. Nothing is stored unless the visitor asks for it. */
import type { Project } from '@rootline/core'
import { FileCode } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { KEYS, matches } from '../../features/commands.ts'
import { useWide } from '../../ui/basic.tsx'
import { TipProvider } from '../../ui/index.tsx'
import { type WorkSession, Workspace } from '../editor/workspace.ts'
import { projects } from '../engine/client.ts'
import { storeProject } from '../engine/session.ts'
import { clock } from '../format.ts'
import { Panes } from '../parts/Panes.tsx'
import { buildSample, SAMPLE_TITLE } from '../sample.ts'
import { describe } from '../timeline/describe.ts'
import { Steps } from '../timeline/steps.ts'
import { Timeline } from '../timeline/Timeline.tsx'
import { usePlayer } from '../timeline/usePlayer.ts'

/** A project that lives only in this page. */
class Passing implements WorkSession {
  readonly id = 'demo'
  readonly project: Project = buildSample()
  revision = 0
  private readonly listeners = new Set<() => void>()
  getView = () => ({ phase: 'ready' })
  getRevision = () => this.revision
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  changed(): void {
    this.revision++
    for (const fn of this.listeners) fn()
  }
}

export default function DemoLive() {
  const [{ session, workspace }] = useState(() => {
    const session = new Passing()
    return { session, workspace: new Workspace(session, { remember: false }) }
  })
  const revision = useSyncExternalStore(session.subscribe, session.getRevision)
  const { files, absent, viewing, layout } = useSyncExternalStore(workspace.subscribe, workspace.getView)
  const wide = useWide(768)
  const [note, setNote] = useState('')
  const [keeping, setKeeping] = useState(false)
  const { project } = session
  const steps = useMemo(() => new Steps(project), [project, revision])
  const { shown } = workspace
  const look = useCallback((entry: number) => { setNote(''); workspace.show(entry, new Steps(project).since(entry)) }, [workspace, project])
  const player = usePlayer(steps, shown, look)
  const active = workspace.fileIn(layout.focused)
  useEffect(() => {
    workspace.attach()
    workspace.onRefused = () => setNote('This is the past. Choose “Branch from here” to go on from it.')
    return () => workspace.stop()
  }, [workspace])
  const changed = useMemo(() => new Set(viewing?.since != null ? project.compare(viewing.since, viewing.entry).map((c) => c.file) : []), [project, viewing?.entry, viewing?.since])

  const keep = async () => {
    setKeeping(true)
    setNote('')
    try {
      location.assign(`/app/${await storeProject(projects(), SAMPLE_TITLE, project)}`)
    } catch (e) {
      setNote(`Could not keep it: ${e instanceof Error ? e.message : e}.`)
      setKeeping(false)
    }
  }
  const live = () => { player.play(0); workspace.live() }
  const banner = viewing && (
    <div className="when" role="group" aria-label="The past">
      <strong>Viewing {clock(project.version(shown).updatedAt)}</strong><i>{describe(project, steps.of(shown))}</i>
      <button type="button" className="b small main" onClick={() => { player.play(0); workspace.restore(shown); setNote('Restored as a new step. Ctrl+Z takes it back.') }}>Restore</button>
      <button type="button" className="b small" onClick={() => { player.play(0); workspace.goLive(shown); setNote('Type something. It becomes a branch, and what came after stays.') }}>Branch from here</button>
      <button type="button" className="b small" onClick={live}>Back to live</button>
    </div>
  )
  return (
    <TipProvider>
      <div
        className="demo" onKeyDown={(e) => {
          if (e.target instanceof HTMLInputElement) return
          const act = matches(e, KEYS.undo) ? () => workspace.undo() : matches(e, KEYS.redo) ? () => workspace.redo() : e.key === 'Escape' && viewing ? live : null
          if (!act) return
          e.preventDefault()
          act()
        }}
      >
        {wide && (
          <nav className="demofiles" aria-label="Files of the sample">
            <p className="cap">{SAMPLE_TITLE}</p>
            {files.map((f) => <button key={f.file} type="button" className="row" aria-current={f.file === active} onClick={() => workspace.open(f.file)}><span className="name pl-2"><FileCode size={14} className="flex-none" /><span>{f.path}</span></span>{changed.has(f.file) && <em>changed</em>}</button>)}
            {absent.map((f) => <p key={f.file} className="row gone"><span className="name pl-2"><FileCode size={14} className="flex-none" /><span>{f.path}</span></span></p>)}
          </nav>
        )}
        <div className={`mid ${viewing ? 'past' : ''}`}><Panes workspace={workspace} project={project} share={50} banner={banner} empty="Choose a file." actions={<button type="button" className="b small m-1" disabled={keeping} onClick={() => void keep()}>Keep this</button>} /></div>
        <Timeline
          project={project} steps={steps} shown={shown} head={project.head.id} onLook={look} onLive={live} file={null} only={null} onOnly={() => {}}
          playing={player.playing} onPlay={player.play} speed={player.speed} onSpeed={player.faster}
        />
        <p role="status" className="demonote">{note}</p>
      </div>
    </TipProvider>
  )
}
