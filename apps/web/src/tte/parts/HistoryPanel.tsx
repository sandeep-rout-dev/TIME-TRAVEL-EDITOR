import type { Project } from '@rootline/core'
import { Diamond, Ellipsis, GitBranch } from 'lucide-react'
import { Ask } from '../ask/Ask.tsx'
import type { StepGroup } from '@rootline/core'
import { type KeyboardEvent, memo, useMemo, useState } from 'react'
import { plural } from '../../ui/files.ts'
import { Menu, MenuItem } from '../../ui/index.tsx'
import { moment } from '../format.ts'
import { describe } from '../timeline/describe.ts'
import type { Steps } from '../timeline/steps.ts'
import { Count } from '../timeline/Timeline.tsx'
import { pathOf } from './Panes.tsx'

const TABS = [['changes', 'Changes'], ['snapshots', 'Snapshots'], ['branches', 'Branches'], ['ask', 'Ask']] as const
export type HistoryTab = (typeof TABS)[number][0]
const BATCH = 60

/** The last entry of a line. */
export const tipOf = (p: Project, line: number) => {
  let id = line
  for (let next: number | undefined = id; next !== undefined;) {
    id = next
    next = p.children(id).find((c) => p.parent(c) === id && p.lineOf(c) === line)
  }
  return id
}

export function HistoryPanel({ project, steps, shown, head, writable, tab, onTab, file, onLook, onSnapshot, onUnname, onRenameLine, onWork, onMerge, onCompare }: {
  project: Project; steps: Steps; shown: number; head: number; writable: boolean
  tab: HistoryTab; onTab(t: HistoryTab): void
  /** The file in the editor. */
  file: number | null
  onLook(entry: number, file?: number): void
  onSnapshot(entry: number): void; onUnname(entry: number): void
  onRenameLine(line: number): void
  onWork(entry: number): void; onMerge(entry: number): void; onCompare(entry: number): void
}) {
  const [most, setMost] = useState(BATCH)
  const line = project.lineOf(shown)
  const onWay = project.lineOf(head) === line || project.isAncestor(shown, head)
  const chain = useMemo(() => steps.chain(onWay ? head : tipOf(project, line)), [steps, project, onWay, head, line])
  const at = steps.of(shown)
  const snapshots = project.bookmarks().toReversed()
  const keys = (e: KeyboardEvent, i: number) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i + TABS.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    onTab(TABS[to % TABS.length]![0])
    e.currentTarget.parentElement!.querySelectorAll('button')[to % TABS.length]!.focus()
  }
  return (
    <>
      <div className="kinds" role="tablist" aria-label="History">
        {TABS.map(([k, text], i) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-controls="history" tabIndex={tab === k ? 0 : -1} onClick={() => onTab(k)} onKeyDown={(e) => keys(e, i)}>{text}</button>)}
      </div>
      <div className="scroll" role="tabpanel" id="history" aria-label={TABS.find(([k]) => k === tab)![1]} tabIndex={0}>
        {tab === 'ask' && <Ask context={{ project, steps, file, head }} shown={shown} onLook={onLook} />}
        {tab === 'changes' && <>
          <ol>
            {chain.slice(0, most).map((g) => <Change key={g.first} project={project} steps={steps} g={g} on={g === at} onLook={onLook} />)}
          </ol>
          {chain.length > most && <button type="button" className="b small m-2" onClick={() => setMost(most + 200)}>Show earlier changes</button>}
        </>}
        {tab === 'snapshots' && <>
          <button type="button" className="b small mx-2 my-2" disabled={!writable} onClick={() => onSnapshot(shown)}><Diamond size={13} />{shown === head ? 'Take a snapshot' : 'Name this moment'}</button>
          {snapshots.length === 0 && <p className="px-2 py-2 text-soft">Every step is kept anyway. A snapshot gives a moment a name, so that you find it again.</p>}
          <ol>
            {snapshots.map((s) => (
              <li key={s.id} className="withmenu">
                <button type="button" className={`ev ${s.id === shown ? 'on' : ''}`} onClick={() => onLook(s.id)}><b className="snap"><Diamond size={11} fill="currentColor" />{s.label}</b><small>{moment(s.updatedAt)}, {project.lineName(project.lineOf(s.id))}</small></button>
                <Menu trigger={<button type="button" className="ic" aria-label={`Options for ${s.label}`}><Ellipsis size={15} /></button>}>
                  <MenuItem onSelect={() => onCompare(s.id)}>Compare with now</MenuItem>
                  <MenuItem disabled={!writable} onSelect={() => onSnapshot(s.id)}>Rename</MenuItem>
                  <MenuItem disabled={!writable} onSelect={() => onUnname(s.id)}>Remove the name</MenuItem>
                </Menu>
              </li>
            ))}
          </ol>
        </>}
        {tab === 'branches' && <>
          <ol>
            {project.lines().map((l) => {
              const tip = tipOf(project, l)
              const here = project.lineOf(head) === l
              const inside = project.contains(head, tip)
              return (
                <li key={l} className="withmenu">
                  <button type="button" className={`ev ${line === l ? 'on' : ''}`} onClick={() => onLook(tip)}>
                    <b><GitBranch size={12} />{project.lineName(l)}</b>
                    <small>{moment(project.version(tip).updatedAt)}{here ? ', you work here' : inside ? ', already merged' : ''}</small>
                  </button>
                  <Menu trigger={<button type="button" className="ic" aria-label={`Options for ${project.lineName(l)}`}><Ellipsis size={15} /></button>}>
                    <MenuItem disabled={!writable || head === tip} onSelect={() => onWork(tip)}>Work on this branch</MenuItem>
                    <MenuItem disabled={!writable || inside} onSelect={() => onMerge(tip)}>Merge into {project.lineName(project.lineOf(head))}</MenuItem>
                    <MenuItem disabled={head === tip} onSelect={() => onCompare(tip)}>Compare with now</MenuItem>
                    <MenuItem disabled={!writable} onSelect={() => onRenameLine(l)}>Rename</MenuItem>
                  </Menu>
                </li>
              )
            })}
          </ol>
          {project.lines().length === 1 && <p className="px-2 py-2 text-soft">To start a branch, go back to an earlier moment and choose “Branch from here”. {plural(project.size - 1, 'step')} so far are on this one.</p>}
        </>}
      </div>
    </>
  )
}

/** Drawn once for each state of the history, so that a drag redraws two rows and not all of them. */
const Change = memo(function Change({ project, steps, g, on, onLook }: { project: Project; steps: Steps; g: StepGroup; on: boolean; onLook(entry: number): void }) {
  const name = project.version(g.last).label
  return (
    <li>
      <button type="button" className={`ev ${on ? 'on' : ''}`} {...(on && { 'aria-current': 'true' })} onClick={() => onLook(g.last)}>
        <b>{describe(project, g)}</b><Count {...steps.lines(g)} />
        <small>{moment(g.to)}{g.file !== null && g.kind === 'edit' && <span className="path"> {pathOf(project, g.file)}</span>}</small>
        {name && <small className="snap"><Diamond size={10} fill="currentColor" />{name}</small>}
      </button>
    </li>
  )
})
