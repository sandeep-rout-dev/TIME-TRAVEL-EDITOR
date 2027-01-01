import type { Project } from '@rootline/core'
import { X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react'
import type { Workspace } from '../editor/workspace.ts'
import { changeSettings, LIMITS } from '../settings.ts'
import type { Pane } from '../editor/layout.ts'

/** The editors side by side, each with its tabs. */
export function Panes({ workspace, project, share, empty, actions, banner }: { workspace: Workspace; project: Project; share: number; empty: ReactNode; /** Above the code of the pane in use. */ banner: ReactNode; actions: ReactNode }) {
  const { panes, focused } = workspace.getView().layout
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="panes" ref={box}>
      {panes.map((pane, i) => (
        <section key={i} onPointerDown={(e) => { if ((e.target as Element).closest('.blank')) workspace.use(i) }} aria-label={panes.length > 1 ? (i === 0 ? 'Left editor' : 'Right editor') : 'Editor'} className={`pane ${i === focused ? 'focused' : ''}`} style={{ width: panes.length === 1 ? '100%' : `${i === 0 ? share : 100 - share}%` }}>
          <Tabs workspace={workspace} project={project} pane={pane} index={i}>{i === panes.length - 1 && actions}</Tabs>
          {i === focused && banner}
          <Code workspace={workspace} project={project} index={i} empty={empty} />
          {i === 0 && panes.length > 1 && <Grip label="Width of the left editor" value={share} limits={LIMITS.share} step={5} onChange={(v) => changeSettings({ share: v })} read={(x) => { const b = box.current!.getBoundingClientRect(); return ((x - b.left) / b.width) * 100 }} />}
        </section>
      ))}
    </div>
  )
}

/** Names of files that share their last part get the folder too. */
function tabName(path: string, others: readonly string[]): string {
  const name = path.split('/').at(-1)!
  return others.filter((o) => o.split('/').at(-1) === name).length > 1 ? path.split('/').slice(-2).join('/') : name
}

/** The last path a file had, also when it isn't in the project at this moment. */
export function pathOf(project: Project, file: number, at = project.head.id): string {
  const now = project.version(at).tree.get(file)
  if (now) return now.path
  for (let id = project.size - 1; id >= 0; id--) {
    const then = project.version(id).tree.get(file)
    if (then) return then.path
  }
  return 'File'
}

function Tabs({ workspace, project, pane, index, children }: { workspace: Workspace; project: Project; pane: Pane; index: number; children: ReactNode }) {
  const { shown } = workspace
  const visible = workspace.fileIn(index)
  // A file that is only being looked at gets a tab for as long as it is shown.
  const files = visible !== null && !pane.tabs.includes(visible) ? [...pane.tabs, visible] : pane.tabs
  const paths = files.map((f) => pathOf(project, f, shown))
  const list = useRef<HTMLDivElement>(null)
  // Asking where things are is slow while the timeline is dragged, and few tabs always fit.
  useEffect(() => { if (files.length > 3) list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [visible])
  const onKey = (e: KeyboardEvent, i: number) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: files.length - 1 }[e.key]
    if (to !== undefined) {
      e.preventDefault()
      list.current!.querySelectorAll<HTMLElement>('[role=tab]')[(to + files.length) % files.length]!.focus()
    }
    if (e.key === 'Delete') workspace.close(files[i]!, index)
  }
  return (
    <div className="tabs">
      <div className="tablist" role="tablist" aria-label="Open files" ref={list}>
        {files.map((file, i) => {
          const on = file === visible
          const passing = i >= pane.tabs.length
          return (
            <div key={file} className={`tab ${on ? 'on' : ''} ${passing ? 'passing' : ''}`} role="presentation" onAuxClick={(e) => { if (e.button === 1) workspace.close(file, index) }}>
              <button type="button" role="tab" aria-keyshortcuts="Delete" aria-selected={on} aria-controls={`code-${index}`} tabIndex={on ? 0 : -1} title={paths[i]} onClick={() => workspace.open(file, index)} onKeyDown={(e) => onKey(e, i)}>{tabName(paths[i]!, paths)}</button>
              {/* For the mouse. A list of tabs may hold only tabs; the Delete key and the "More" menu close one too. */}
              {!passing && <button type="button" className="ic" tabIndex={-1} aria-hidden="true" title={`Close ${paths[i]}`} onClick={() => workspace.close(file, index)}><X size={13} /></button>}
            </div>
          )
        })}
      </div>
      {children}
    </div>
  )
}

function Code({ workspace, project, index, empty }: { workspace: Workspace; project: Project; index: number; empty: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => workspace.mount(index, box.current!), [workspace, index])
  const file = workspace.fileIn(index)
  const here = file !== null && project.version(workspace.shown).tree.get(file) !== undefined
  return (
    <div className="code" id={`code-${index}`} {...(file !== null && { role: 'tabpanel', 'aria-label': pathOf(project, file) })}>
      <div className="cm" ref={box} hidden={!here} />
      {file === null ? <div className="blank">{empty}</div> : !here && (
        <div className="blank"><p><strong className="font-medium text-ink">{pathOf(project, file)}</strong> isn’t in the project at this moment.</p></div>
      )}
    </div>
  )
}

/** An edge that can be dragged, or moved with the arrow keys. */
export function Grip({ label, value, limits: [least, most], step, onChange, read, left, row }: {
  /** The edge is on the left of what it resizes. */ left?: boolean; /** The edge is above, and moves up and down. */ row?: boolean; label: string; value: number; limits: readonly [number, number]; step: number; onChange(v: number): void; /** The value for a place on the screen. */ read(x: number): number
}) {
  const dragging = useRef(false)
  const set = (v: number) => onChange(Math.round(Math.min(most, Math.max(least, v))))
  return (
    <div
      role="separator" aria-label={label} aria-orientation={row ? 'horizontal' : 'vertical'} aria-valuenow={value} aria-valuemin={least} aria-valuemax={most} tabIndex={0} className={`grip ${row ? 'rows' : 'col'} ${left ? 'left' : ''}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true }}
      onPointerMove={(e) => { if (dragging.current) set(read(row ? e.clientY : e.clientX)) }}
      onPointerUp={() => { dragging.current = false }}
      onPointerCancel={() => { dragging.current = false }}
      onKeyDown={(e) => {
        const by = (row ? { ArrowUp: -step, ArrowDown: step } : { ArrowLeft: -step, ArrowRight: step } as Record<string, number>)[e.key as 'ArrowUp']
        if (by === undefined) return
        e.preventDefault()
        set(value + by)
      }}
    />
  )
}
