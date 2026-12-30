import { openSearchPanel } from '@codemirror/search'
import { exportProject, gzip } from '@rootline/core'
import { Code2, Columns2, Ellipsis, Files, PanelLeft, Search, Settings as Gear, Square } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'wouter'
import { download, plural } from '../../engine/app.ts'
import { decode, normalizeLines } from '../../engine/host.ts'
import { enterAs, leave } from '../../engine/registry.ts'
import type { SaveState } from '../../engine/session.ts'
import { type Command, type Keys, keysFor, matches } from '../../features/commands.ts'
import { useWide } from '../../ui/basic.tsx'
import { Menu, MenuItem, Notice, Tip } from '../../ui/index.tsx'
import { projects } from '../engine/client.ts'
import { ProjectSession } from '../engine/session.ts'
import { languageOf } from '../editor/languages.ts'
import { Workspace } from '../editor/workspace.ts'
import { chosen } from '../files/intake.ts'
import type { Row } from '../files/tree.ts'
import { zip } from '../files/zip.ts'
import { Explorer, type Naming } from '../parts/Explorer.tsx'
import { FileSearch } from '../parts/FileSearch.tsx'
import { Finder } from '../parts/Finder.tsx'
import { Mark } from '../parts/Logo.tsx'
import { Grip, Panes, pathOf } from '../parts/Panes.tsx'
import { SettingsDialog } from '../parts/SettingsDialog.tsx'
import { changeSettings, getSettings, LIMITS, useSettings } from '../settings.ts'

const KEYS = {
  finder: { pc: 'Ctrl K', mac: '⌘ K' },
  undo: { pc: 'Ctrl Z', mac: '⌘ Z' },
  redo: { pc: 'Ctrl Shift Z', mac: '⌘ Shift Z' },
  redoToo: { pc: 'Ctrl Y', mac: '⌘ Y' },
  save: { pc: 'Ctrl S', mac: '⌘ S' },
  find: { pc: 'Ctrl F', mac: '⌘ F' },
  search: { pc: 'Ctrl Shift F', mac: '⌘ Shift F' },
  side: { pc: 'Ctrl B', mac: '⌘ B' },
  split: { pc: 'Ctrl \\', mac: '⌘ \\' },
  create: { pc: 'Alt N', mac: 'Ctrl N' },
  close: { pc: 'Alt W', mac: 'Ctrl W' },
  next: { pc: 'Alt ]', mac: 'Ctrl ]' },
  previous: { pc: 'Alt [', mac: 'Ctrl [' },
} satisfies Record<string, Keys>

const STATUS: Record<SaveState, string> = { saving: 'Saving', saved: 'Saved on this device', failed: 'Could not save', deleted: 'Deleted in another tab' }

export function WorkbenchPage({ id }: { id: string }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  useEffect(() => {
    const session = enterAs(id, () => ProjectSession.open(projects(), id, { coalesce: { pauseMs: getSettings().pause * 1000 } }))
    const w = new Workspace(session)
    setWorkspace(w)
    return () => {
      w.stop()
      leave(session)
    }
  }, [id])
  return workspace && workspace.session.id === id ? <Workbench key={id} workspace={workspace} /> : null
}

type Side = 'files' | 'search'
interface Toast { text: string; undo?: boolean }

function Workbench({ workspace }: { workspace: Workspace }) {
  const { session } = workspace
  const view = useSyncExternalStore(session.subscribe, session.getView)
  const { layout, files, revision } = useSyncExternalStore(workspace.subscribe, workspace.getView)
  const settings = useSettings()
  const wide = useWide(768)
  const [, go] = useLocation()
  const [side, setSide] = useState<Side>('files')
  const [phoneSide, setPhoneSide] = useState(false)
  const [naming, setNaming] = useState<Naming | null>(null)
  const [asked, askSearch] = useState({ text: '' })
  const [finder, setFinder] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [damageSeen, setDamageSeen] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const adding = useRef<HTMLInputElement>(null)
  const { phase, save } = view
  const open = phase === 'ready' || phase === 'locked'
  const writable = phase === 'ready'
  const { project } = session
  const title = view.meta?.title ?? ''
  const { active } = layout.panes[layout.focused]!
  const sideOpen = wide ? settings.sideOpen ?? true : phoneSide
  const showSide = (yes: boolean) => (wide ? changeSettings({ sideOpen: yes }) : setPhoneSide(yes))

  useEffect(() => { document.title = title ? `${title} · TTE` : 'TTE' }, [title])
  useEffect(() => { if (open) workspace.attach() }, [workspace, phase === 'loading', project])
  useEffect(() => { workspace.reconfigure() }, [workspace, writable])
  useEffect(() => { workspace.setWrap(settings.wrap) }, [workspace, settings.wrap])
  useEffect(() => { project.configure({ pauseMs: settings.pause * 1000 }) }, [project, settings.pause])
  useEffect(() => { if (open && wide) workspace.focus() }, [workspace, open])
  // Two editors do not fit on a phone. Every tab is kept.
  useEffect(() => { if (open && !wide) workspace.merge() }, [workspace, open, wide])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast])

  const opened = (file: number) => {
    workspace.open(file)
    setPhoneSide(false)
  }
  const name = (n: Naming) => {
    setSide('files')
    showSide(true)
    setNaming(n)
  }
  const search = () => {
    const text = workspace.selected()
    setSide('search')
    showSide(true)
    askSearch({ text })
  }
  const remove = (files: number[], what: string) => {
    workspace.remove(files)
    setToast({ text: `Deleted ${what}. It stays in the history.`, undo: true })
  }
  const rename = (row: Row, path: string) => { workspace.act((p) => (row.kind === 'file' ? p.rename(row.file, path) : p.moveFolder(row.path, path))) }
  const add = async (picked: File[]) => {
    const { take, left } = chosen(picked.map((f) => ({ path: f.name, size: f.size, from: f })))
    const out = [...left]
    const texts: [string, string][] = []
    for (const f of take) {
      try {
        if (project.find(f.path) !== null) throw new RangeError()
        texts.push([f.path, normalizeLines(decode(new Uint8Array(await f.from.arrayBuffer())))])
      } catch {
        out.push(f.path)
      }
    }
    try {
      if (texts.length > 0) opened(workspace.act((p) => p.createMany(texts))[0]!)
      if (out.length > 0) setToast({ text: `Not added, because the name is taken, or it is not text or too large: ${out.join(', ')}` })
    } catch (e) {
      setToast({ text: `Could not add the files: ${e instanceof Error ? e.message : e}.` })
    }
  }
  const saveZip = () => download(`${title}.zip`, zip(project.files().map((f) => [f.path, project.text(f.file)] as const)), 'application/zip')
  /** From the page's own copy, so it is complete even when saving is the problem. */
  const saveFile = async () => download(`${title}.tte`, await gzip(exportProject(project, title)))
  const saveOne = () => { if (active !== null && project.head.tree.get(active)) download(pathOf(project, active).split('/').at(-1)!, project.text(active), 'text/plain;charset=utf-8') }
  const saveAside = async () => download(`${title} set aside.json`, await projects().rescued(session.id), 'application/json')

  const split = layout.panes.length > 1
  const commands: Command[] = [
    { id: 'undo', title: 'Undo', keys: KEYS.undo, enabled: () => writable && project.head.id !== 0, run: () => workspace.undo() },
    { id: 'redo', title: 'Redo', keys: KEYS.redo, enabled: () => writable && project.children(project.head.id).length > 0, run: () => workspace.redo() },
    { id: 'create', title: 'New file', keys: KEYS.create, enabled: () => writable, run: () => name({ what: 'new', value: '' }) },
    { id: 'add', title: 'Add files from this device', enabled: () => writable, run: () => adding.current!.click() },
    { id: 'find', title: 'Find and replace in this file', keys: KEYS.find, enabled: () => active !== null, run: () => workspace.run(openSearchPanel) },
    { id: 'search', title: 'Search in all files', keys: KEYS.search, enabled: () => open, run: search },
    { id: 'split', title: split ? 'Close the second editor' : 'Split the editor', keys: KEYS.split, enabled: () => wide && active !== null, run: () => (split ? workspace.merge() : (workspace.split(), workspace.focus())) },
    { id: 'next', title: 'Next tab', keys: KEYS.next, enabled: () => active !== null, run: () => workspace.step(1) },
    { id: 'previous', title: 'Previous tab', keys: KEYS.previous, enabled: () => active !== null, run: () => workspace.step(-1) },
    { id: 'close', title: 'Close this tab', keys: KEYS.close, enabled: () => active !== null, run: () => { workspace.close(); workspace.focus() } },
    { id: 'side', title: sideOpen ? 'Hide the side panel' : 'Show the side panel', keys: KEYS.side, enabled: () => true, run: () => showSide(!sideOpen) },
    { id: 'wrap', title: settings.wrap ? 'Stop wrapping long lines' : 'Wrap long lines', enabled: () => true, run: () => changeSettings({ wrap: !settings.wrap }) },
    { id: 'one', title: 'Download this file', enabled: () => open && active !== null, run: saveOne },
    { id: 'zip', title: 'Download the files as a zip', enabled: () => open && files.length > 0, run: saveZip },
    { id: 'file', title: 'Download the project with its history', enabled: () => open, run: () => void saveFile() },
    { id: 'save', title: 'Save now', keys: KEYS.save, enabled: () => writable, run: () => void session.flush() },
    { id: 'settings', title: 'Settings', enabled: () => true, run: () => setSettingsOpen(true) },
    { id: 'projects', title: 'All projects', enabled: () => true, run: () => go('/next') },
  ]
  const latest = useRef(commands)
  latest.current = commands
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matches(e, KEYS.finder)) {
        e.preventDefault()
        return setFinder((f) => !f)
      }
      if (document.querySelector('[role=dialog]')) return
      const c = latest.current.find((x) => x.keys && matches(e, x.keys)) ?? (matches(e, KEYS.redoToo) ? latest.current.find((x) => x.id === 'redo') : undefined)
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      if (!c || (field && (c.id === 'undo' || c.id === 'redo'))) return
      e.preventDefault()
      e.stopPropagation()
      if (c.enabled()) c.run()
    }
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  }, [])
  const run = (id: string) => () => { const c = commands.find((x) => x.id === id)!; if (c.enabled()) c.run() }
  const item = (id: string) => { const c = commands.find((x) => x.id === id)!; return <MenuItem key={id} disabled={!c.enabled()} onSelect={() => setTimeout(c.run, 0)}><span className="mr-auto">{c.title}</span>{c.keys && <kbd className="pl-6 max-sm:hidden">{keysFor(c.keys)}</kbd>}</MenuItem> }

  const openedNow = useStable(opened)
  const createNow = useStable((path: string) => { workspace.create(path); setPhoneSide(false) })
  const renameNow = useStable(rename)
  const removeNow = useStable(remove)
  const addNow = useStable(run('add'))

  if (phase === 'missing') return <Stuck title="This project isn’t on this device">It may have been deleted, or made in another browser. TTE keeps projects only where they were made.</Stuck>
  if (phase === 'unreadable' || phase === 'blocked') {
    const raw = <button type="button" className="b" onClick={async () => download('project-data.json', await projects().rescued(session.id), 'application/json')}>Download its raw data</button>
    return phase === 'unreadable'
      ? <Stuck title="This project can’t be opened" actions={raw}>Its stored data is damaged ({view.problem}). Nothing has been deleted.</Stuck>
      : <Stuck title="TTE can’t reach its storage" actions={<><button type="button" className="b" onClick={() => location.reload()}>Try again</button>{raw}</>}>Your browser may be blocking storage for this site, or the disk may be full. ({view.problem})</Stuck>
  }

  const choose = (s: Side) => {
    const same = sideOpen && side === s
    if (s === 'search' && !same) return search()
    setSide(s)
    showSide(!same)
  }
  const report = view.report
  const damaged = (report?.dropped ?? 0) + (report?.files.length ?? 0) > 0

  return (
    <div className="tte" style={{ '--code-size': `${settings.codeSize}px` } as React.CSSProperties}>
      <header className="top">
        <Link href="/next" aria-label="All projects" title="All projects"><Mark /></Link>
        <h1 className="sr-only">{title || 'Opening a project'}</h1>
        <Title key={title} title={title} disabled={!writable} onRename={(t) => session.rename(t)} />
        {active !== null && <span className="crumb" aria-hidden="true">/ {pathOf(project, active)}</span>}
        <button type="button" className="finder" onClick={() => setFinder(true)}><Search size={14} /><span>Files and commands</span><kbd aria-hidden="true">{keysFor(KEYS.finder)}</kbd></button>
        <Tip text={`${sideOpen ? 'Hide' : 'Show'} the side panel (${keysFor(KEYS.side)})`}><button type="button" className="ic wide" aria-label="Side panel" aria-pressed={sideOpen} onClick={run('side')}><PanelLeft size={17} /></button></Tip>
        <Menu trigger={<button type="button" className="ic" aria-label="More" title="More" disabled={!open}><Ellipsis size={18} /></button>}>
          {['undo', 'redo', 'create', 'add', 'find', 'close', 'one', 'zip', 'file', 'settings', 'projects'].map(item)}
          {view.aside > 0 && <MenuItem onSelect={() => void saveAside()}>Download what was set aside as damaged</MenuItem>}
        </Menu>
      </header>

      <div className="notices">
        {phase === 'locked' && (
          <Notice actions={view.available && <button type="button" className="b small" onClick={() => session.takeOver()}>Edit here</button>}>
            {view.available ? 'The other tab has closed this project. You can edit it here now.' : 'This project is open in another tab, so it’s read-only here. Close it there to edit here.'}
          </Notice>
        )}
        {open && !damageSeen && damaged && (
          <Notice tone="problem" actions={<><button type="button" className="b small" onClick={() => void saveAside()}>Download it</button><button type="button" className="b small" onClick={() => setDamageSeen(true)}>Dismiss</button></>}>
            Some stored data was damaged and has been set aside.
            {report!.dropped > 0 && ` ${plural(report!.dropped, 'change')} after number ${report!.kept - 1} could not be read.`}
            {report!.files.map((f) => ` ${f.path ?? 'A file'} ${f.kept === 0 ? 'could not be read at all' : `lost ${plural(f.dropped, 'version')}`}.`)}
          </Notice>
        )}
        {save === 'failed' && (
          <Notice tone="problem" actions={<><button type="button" className="b small" onClick={() => void session.retry()}>Retry</button><button type="button" className="b small" onClick={() => void saveFile()}>Download a copy</button></>}>
            Could not save ({view.problem}). You can keep working; TTE will keep trying.
          </Notice>
        )}
        {save === 'deleted' && (
          <Notice tone="problem" actions={<button type="button" className="b small" onClick={() => void session.saveAsCopy(`${title} (copy)`).then((id) => go(`/next/${id}`), (e) => setToast({ text: `Could not keep it: ${e instanceof Error ? e.message : e}.` }))}>Keep it as a new project</button>}>
            This project was deleted in another tab. What you see here is no longer saved.
          </Notice>
        )}
      </div>

      <nav className="acts" aria-label="Tools">
        <Tip text="Files"><button type="button" className="ic" aria-label="Files" aria-pressed={sideOpen && side === 'files'} onClick={() => choose('files')}><Files size={19} /></button></Tip>
        <Tip text={`Search in all files (${keysFor(KEYS.search)})`}><button type="button" className="ic" aria-label="Search" aria-pressed={sideOpen && side === 'search'} onClick={() => choose('search')}><Search size={19} /></button></Tip>
        <Tip text="Settings"><button type="button" className="ic mt-auto" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Gear size={19} /></button></Tip>
      </nav>
      {sideOpen && (
        <aside className="side" aria-label={side === 'files' ? 'Files' : 'Search'} style={{ width: settings.side }}>
          {!open ? <p role="status" className="p-4 text-soft">Opening</p> : side === 'files' ? (
            <Explorer
              files={files} active={active} writable={writable} naming={naming} onNaming={setNaming} onOpen={openedNow}
              onCreate={createNow} onRename={renameNow} onRemove={removeNow} onAdd={addNow}
            />
          ) : <FileSearch project={project} revision={revision} initial={asked} onGo={(file, from, to) => { workspace.goTo(file, from, to); setPhoneSide(false) }} />}
          <Grip label="Width of the side panel" value={settings.side} limits={LIMITS.side} step={16} onChange={(v) => changeSettings({ side: v })} read={(x) => x - 48} />
        </aside>
      )}
      <Panes
        workspace={workspace} project={project} share={settings.share}
        empty={open && <>
          <p>{files.length === 0 ? 'This project has no files.' : 'No file is open.'}</p>
          <dl>
            {[['Files and commands', KEYS.finder], ['New file', KEYS.create], ['Search in all files', KEYS.search]].map(([t, k]) => <div key={t as string} className="contents"><dt>{t as string}</dt><dd><kbd>{keysFor(k as Keys)}</kbd></dd></div>)}
          </dl>
        </>}
        actions={<Tip text={`${split ? 'Close the second editor' : 'Split the editor'} (${keysFor(KEYS.split)})`}><button type="button" className="ic wide m-0.5" aria-label={split ? 'Close the second editor' : 'Split the editor'} disabled={active === null} onClick={run('split')}>{split ? <Square size={15} /> : <Columns2 size={16} />}</button></Tip>}
      />

      <footer className="stat">
        <b>{open && project.lineName(project.lineOf(project.head.id))}</b>
        <span role="status" data-testid="save">{open ? STATUS[save] : 'Opening'}</span>
        {open && <span>{plural(project.size - 1, 'change')}</span>}
        {active !== null && open && <><CaretPlace workspace={workspace} /><span>{languageOf(pathOf(project, active)).name}</span></>}
      </footer>
      <nav className="dock" aria-label="Views">
        {([['files', 'Files', Files], ['code', 'Code', Code2], ['search', 'Search', Search]] as const).map(([k, text, Icon]) => (
          <button key={k} type="button" aria-pressed={phoneSide ? side === k : k === 'code'} onClick={() => { if (k === 'code') setPhoneSide(false); else { setSide(k); setPhoneSide(true); if (k === 'search') askSearch({ text: '' }) } }}><Icon size={20} />{text}</button>
        ))}
      </nav>

      {toast && (
        <div role="status" className="toast pop">
          <span className="min-w-0">{toast.text}</span>
          {toast.undo && <button type="button" className="b small" onClick={() => { workspace.undo(); setToast(null) }}>Undo</button>}
          <button type="button" className="b small" onClick={() => setToast(null)}>Dismiss</button>
        </div>
      )}
      <input ref={adding} type="file" multiple hidden aria-label="Add files" onChange={(e) => { const picked = [...e.target.files ?? []]; e.target.value = ''; void add(picked) }} />
      <Finder open={finder} files={files} commands={commands} onFile={opened} onClose={() => setFinder(false)} onCloseAutoFocus={(e) => { e.preventDefault(); workspace.focus() }} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}

/** The same function for ever, doing what the newest one would. */
function useStable<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  const newest = useRef(fn)
  newest.current = fn
  return useCallback((...args: A) => newest.current(...args), [])
}

/** On its own, so that moving the caret draws nothing else. */
function CaretPlace({ workspace }: { workspace: Workspace }) {
  const c = useSyncExternalStore(workspace.subscribeCaret, workspace.getCaret)
  return <span className="right">Ln {c.line}, Col {c.column}{c.selected > 0 && ` (${c.selected} selected)`}{c.carets > 1 && `, ${c.carets} carets`}</span>
}

function Title({ title, disabled, onRename }: { title: string; disabled: boolean; onRename(t: string): Promise<void> }) {
  const [text, setText] = useState(title)
  const sent = useRef(title)
  const done = () => {
    const t = text.trim()
    if (!t || t === sent.current) return setText(sent.current)
    sent.current = t
    onRename(t).catch(() => { sent.current = title; setText(title) })
  }
  // Going back in the browser removes the field without a blur event.
  const finish = useRef(done)
  finish.current = done
  useEffect(() => () => finish.current(), [])
  return (
    <input
      aria-label="Project name" className="title" value={text} disabled={disabled} maxLength={120} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setText(title)
      }}
    />
  )
}

function Stuck({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="mx-auto flex h-full max-w-lg flex-col justify-center gap-3 p-6">
      <Mark size={32} />
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-soft">{children}</p>
      <div className="mt-3 flex flex-wrap gap-2"><Link href="/next" className="b main">See your projects</Link>{actions}</div>
    </main>
  )
}
