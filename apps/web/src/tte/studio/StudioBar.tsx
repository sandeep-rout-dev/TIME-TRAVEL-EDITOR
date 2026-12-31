import { ArrowLeft, ChartColumn, Columns3, Dna, GitBranch, Maximize, Play } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Tip } from '../../ui/index.tsx'

export const VIEWS = [['replay', 'Replay', Play], ['branches', 'Branches', GitBranch], ['dna', 'Code DNA', Dna], ['versions', 'Versions', Columns3], ['statistics', 'Statistics', ChartColumn]] as const
export type StudioView = (typeof VIEWS)[number][0]

/** The part of the address after the project: "studio", "studio/branches", or anything else for the editor. */
export function studioView(rest: string | undefined): StudioView | null {
  const [first, view] = (rest ?? '').split('/')
  if (first !== 'studio') return null
  return VIEWS.find(([k]) => k === view)?.[0] ?? 'replay'
}

export function StudioBar({ title, view, onView, onClose }: { title: string; view: StudioView; onView(v: StudioView): void; onClose(): void }) {
  const list = useRef<HTMLElement>(null)
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [view])
  // The button that opened the Studio is gone, so the focus would be too.
  useEffect(() => { if (document.activeElement === document.body) list.current?.querySelector<HTMLElement>('[aria-current]')?.focus() }, [])
  return (
    <header className="top">
      <button type="button" className="b small" onClick={onClose}><ArrowLeft size={14} />Editor</button>
      <h1 className="font-medium truncate max-sm:sr-only">{title}<span className="sr-only">: Studio</span></h1>
      <nav className="views" aria-label="Studio" ref={list}>
        {VIEWS.map(([k, text, Icon]) => <button key={k} type="button" aria-current={k === view ? 'page' : undefined} onClick={() => onView(k)}><Icon size={15} />{text}</button>)}
      </nav>
      {document.fullscreenEnabled && <Tip text="Use the whole screen"><button type="button" className="ic wide" aria-label="Use the whole screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { /* the browser said no */ })}><Maximize size={16} /></button></Tip>}
    </header>
  )
}
