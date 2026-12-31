import type { Project } from '@rootline/core'
import { Layers as Icon, X } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { plural } from '../../ui/files.ts'
import { Menu, MenuItem } from '../../ui/index.tsx'
import { AGES, type Layer, LAYERS } from '../editor/layers.ts'
import type { Workspace } from '../editor/workspace.ts'
import { moment } from '../format.ts'
import { SPANS } from '../studio/lines.ts'

/** Chooses what is drawn over the code. */
export function LayerMenu({ layer, disabled, onLayer }: { layer: Layer; disabled: boolean; onLayer(l: Layer): void }) {
  return (
    <Menu trigger={<button type="button" className="ic m-0.5" aria-label="Layers over the code" title="Layers over the code" aria-pressed={layer !== 'none'} disabled={disabled}><Icon size={16} /></button>}>
      {LAYERS.map(([k, text]) => <MenuItem key={k} onSelect={() => onLayer(k)}><span className="w-3" aria-hidden="true">{layer === k ? '✓' : ''}</span>{text}{layer === k && <span className="sr-only"> (chosen)</span>}</MenuItem>)}
    </Menu>
  )
}

const FAILED = 'This could not be worked out for this file. The code itself is not affected.'

/** Says in words what the chosen layer shows, and holds its controls. */
export function LayerBar({ workspace, project, onLook }: { workspace: Workspace; project: Project; onLook(entry: number): void }) {
  const { layer, span, marked } = workspace.getView()
  if (layer === 'none') return null
  return (
    <div className="layer" role="group" aria-label={LAYERS.find(([k]) => k === layer)![1]}>
      {layer === 'ages' && <><span className="older" aria-hidden="true">Older{Array.from({ length: AGES }, (_, i) => <i key={i} className={`age age-${i}`} />)}Newer</span><Written workspace={workspace} project={project} onLook={onLook} /></>}
      {layer === 'heat' && <>
        <label>Changes in <select value={span} onChange={(e) => workspace.setSpan(e.target.value as typeof span)}>{SPANS.map(([k, text]) => <option key={k} value={k}>{text}</option>)}</select></label>
        <p role="status">{marked === 'counting' ? 'Counting' : marked === 'failed' ? FAILED : marked === 0 ? 'No line was rewritten in this time.' : `${plural(marked, 'line')} rewritten. The number says how often.`}</p>
      </>}
      {layer === 'gone' && <p role="status">{marked === 'counting' ? 'Looking for deleted lines' : marked === 'failed' ? FAILED : marked === 0 ? 'Nothing that was deleted here is missing now.' : `${plural(marked, 'deleted block')}, shown where ${marked === 1 ? 'it was' : 'they were'}.`}</p>}
      <button type="button" className="ic" aria-label="Close this layer" title="Close" onClick={() => workspace.setLayer('none')}><X size={15} /></button>
    </div>
  )
}

/** On its own, so that moving the caret draws nothing else. */
function Written({ workspace, project, onLook }: { workspace: Workspace; project: Project; onLook(entry: number): void }) {
  useSyncExternalStore(workspace.subscribeCaret, workspace.getCaret)
  const at = workspace.writtenAt()
  if (!at) return <p>Put the caret on a word to see when it was written.</p>
  return (
    <>
      <p><code>{at.word.length > 24 ? `${at.word.slice(0, 23)}…` : at.word}</code> written {moment(project.version(at.entry).updatedAt)}</p>
      <button type="button" className="b small" disabled={at.entry === workspace.shown} onClick={() => onLook(at.entry)}>Go there</button>
    </>
  )
}
