import { ArrowLeft, Bookmark, Clock, Columns2, Command as CommandIcon, Download, GitMerge, History as HistoryIcon, PanelBottom, Pencil, Search, Settings as Gear } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'wouter'
import { Editor } from '../editor/Editor.tsx'
import type { EditorLink } from '../editor/link.ts'
import { ageMarks, matchMarks, type Written } from '../editor/marks.ts'
import { exportHistory, gzip } from '@rootline/core'
import { download, plural, storage } from '../engine/app.ts'
import { enter, leave as leaveDocument, setUnfinished } from '../engine/open.ts'
import type { DocSession, SessionView } from '../engine/session.ts'
import { type Command, KEYS, keysFor, matches } from '../features/commands.ts'
import { Compare, type Stepper } from '../features/Compare.tsx'
import { type Ends, startingEnds } from '../features/compare.ts'
import { type Found, type SearchBox, SearchPanel } from '../features/SearchPanel.tsx'
import { Merge, type Choices } from '../features/Merge.tsx'
import { mergeable } from '../features/merge.ts'
import { Palette } from '../features/Palette.tsx'
import { SettingsDialog } from '../features/Settings.tsx'
import { changeSettings, getSettings, LIMITS, useSettings } from '../features/settings.ts'
import { lineColour, LineMap, type MapMarks, when } from '../map/LineMap.tsx'
import { Button, Dialog, Input, Menu, MenuItem, Notice, Tip } from '../ui/index.tsx'

const NARROW = 768

export function EditorPage({ id }: { id: string }) {
  const [session, setSession] = useState<DocSession | null>(null)
  useEffect(() => {
    const s = enter(id, getSettings().pause * 1000)
    setSession(s)
    return () => leaveDocument(s)
  }, [id])
  return session && session.id === id ? <Open key={id} session={session} /> : null
}

/** What the page is for right now. One at a time; the map stays in all of them. */
type Mode = 'write' | 'search' | 'compare' | 'merge'

type Asking = { what: 'line'; line: number } | { what: 'bookmark'; version: number } | null

function Open({ session }: { session: DocSession }) {
  const view = useSyncExternalStore(session.subscribe, session.getView)
  const settings = useSettings()
  const [, go] = useLocation()
  const [link, setLink] = useState<EditorLink | null>(null)
  const [shown, setShown] = useState(0)
  const [asking, ask] = useState<Asking>(null)
  const [palette, setPalette] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [damageSeen, setDamageSeen] = useState(false)
  const [oops, setOops] = useState('')
  const [mode, setMode] = useState<Mode>('write')
  const [ends, setEnds] = useState<Ends>({ a: 0, b: 0, active: 'a' })
  const endsRef = useRef(ends)
  endsRef.current = ends
  /** Where both ends were when a drag on the map began. */
  const beforeDrag = useRef<Ends | null>(null)
  const stepper = useRef<Stepper | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const searchBox = useRef<SearchBox | null>(null)
  const searchFor = useRef('')
  /** The version to merge, and the choices made so far for each branch. Kept here so that leaving can ask first. */
  const [theirs, setTheirs] = useState<number | null>(null)
  const [choices, setChoices] = useState<Choices>(new Map())
  const [leaving, setLeaving] = useState<{ to: Mode } | { to: 'elsewhere'; address: string } | null>(null)
  const [word, setWord] = useState<Written | null>(null)
  const { phase, save } = view
  const open = phase === 'ready' || phase === 'locked'
  const writable = phase === 'ready'
  const h = session.history
  const title = view.meta?.title ?? ''
  const ages = settings.ages && open
  /** Comparing needs the map, so it comes out for that even when it is kept hidden. */
  const [lent, lend] = useState(false)
  const mapOpen = lent || (settings.mapOpen ?? innerWidth >= NARROW)
  const toggleMap = () => {
    lend(false)
    changeSettings({ mapOpen: !mapOpen })
  }

  useEffect(() => { document.title = title ? `${title} · Rootline` : 'Rootline' }, [title])

  const halfMerged = mode === 'merge' && [...choices.values()].some((c) => c.some((r) => r !== null))
  useEffect(() => {
    setUnfinished(halfMerged)
    return () => setUnfinished(false)
  }, [halfMerged])
  const start = (m: Mode, sure = false) => {
    if (!sure && halfMerged) return setLeaving({ to: m })
    if (m === 'write') {
      lend(false)
      return setMode(m)
    }
    if (m === 'merge') {
      setChoices(new Map())
      setTheirs(null)
    }
    if (m === 'search') {
      const text = link?.selected() ?? ''
      if (mode === 'search') return searchBox.current?.focus(text)
      searchFor.current = text
    }
    link?.cancelPreview()
    beforeDrag.current = null
    if (m === 'compare') setEnds(startingEnds(h, h.head.id))
    lend(m === 'compare')
    setMode(m)
  }
  const stop = () => start('write')
  const was = useRef(mode)
  useEffect(() => {
    if (mode === 'write' && was.current !== 'write') link?.focus()
    was.current = mode
  }, [mode, link])

  const writeTarget = useMemo(() => ({
    preview: (v: number) => link?.preview(v),
    land: (v: number) => link?.land(v),
    cancelPreview: () => link?.cancelPreview(),
    focus: () => link?.focus(),
  }), [link])

  /** While comparing, the map moves the chosen end and leaves the document alone. */
  const compareTarget = useMemo(() => {
    const move = (v: number) => setEnds((e) => ({ ...e, [e.active]: v }))
    return {
      preview: (v: number) => {
        beforeDrag.current ??= endsRef.current
        move(v)
      },
      land: (v: number) => {
        beforeDrag.current = null
        move(v)
      },
      cancelPreview: () => {
        if (beforeDrag.current) setEnds(beforeDrag.current)
        beforeDrag.current = null
      },
      focus: () => {},
    }
  }, [])
  const branches = useMemo(() => (mode === 'merge' ? mergeable(h, h.head.id) : []), [mode, h, view.revision])
  const source = branches.find((x) => x.version === theirs)?.version ?? branches[0]?.version ?? null
  /** While merging, the map chooses the branch. */
  const mergeTarget = useMemo(() => {
    const choose = (v: number) => {
      const line = branches.find((x) => x.line === h.lineOf(v))
      if (line) setTheirs(line.version)
    }
    return { preview: choose, land: choose, cancelPreview: () => {}, focus: () => {} }
  }, [branches, h])
  const marks = useMemo((): MapMarks | undefined => {
    if (mode === 'merge') return { tags: source === null ? undefined : new Map([[source, 'merge']]) }
    const tags = ages && word && mode !== 'compare' ? new Map([[word.version, 'word']]) : undefined
    if (mode === 'search' && found) return { tags, lit: (v) => (found.counts[v] ?? 0) > 0 }
    if (mode !== 'compare') return { tags }
    return { tags: ends.a === ends.b ? new Map([[ends.a, 'A, B']]) : new Map([[ends.a, 'A'], [ends.b, 'B']]) }
  }, [mode, found, ages, word, source, ends.a, ends.b])
  const [query, matchCase] = mode === 'search' && found ? [found.query, found.caseSensitive] : ['', false]
  useEffect(() => {
    link?.setMarks([
      query ? matchMarks(query, matchCase) : [],
      ages ? ageMarks(link, (line) => lineColour(link.history, line), setWord) : [],
    ])
  }, [link, query, matchCase, ages])
  const onMap = mode === 'compare' ? ends[ends.active] : shown

  const leaveFor = (address: string) => (halfMerged ? setLeaving({ to: 'elsewhere', address }) : go(address))
  const leave = () => leaveFor('/app')
  const saveText = () => download(`${title}.txt`, h.text(onMap), 'text/plain;charset=utf-8')
  /** From the page's own history, so it is complete even when saving is the problem. */
  const saveFile = async () => download(`${title}.rootline`, await gzip(exportHistory(h, title)))
  const saveAside = async () => download(`${title} set aside.json`, await storage().rescued(session.id), 'application/json')
  /** Leaves out storage, for when storage is the problem. */
  const saveCopy = () => download(`${title}.txt`, h.text(), 'text/plain;charset=utf-8')
  const keepCopy = async () => {
    try {
      go(`/app/${await session.saveAsCopy(`${title} (copy)`)}`)
    } catch (e) {
      setOops(`Could not keep it: ${e instanceof Error ? e.message : e}`)
    }
  }

  const writing = mode === 'write' || mode === 'search'
  const steps = mode === 'merge' ? 'conflict' : 'change'
  const commands: Command[] = [
    { id: 'undo', title: 'Undo through history', keys: KEYS.undo, enabled: () => writable && writing && h.head.id !== 0, run: () => link?.undo() },
    { id: 'redo', title: 'Redo through history', keys: KEYS.redo, enabled: () => writable && writing && h.children(h.head.id).length > 0, run: () => link?.redo() },
    { id: 'back', title: 'Back one version', keys: KEYS.back, enabled: () => open && writing && h.parent(h.head.id) !== null, run: () => link?.land(h.parent(h.head.id)!) },
    { id: 'forward', title: 'Forward one version', keys: KEYS.forward, enabled: () => open && writing && next() !== null, run: () => link?.land(next()!) },
    { id: 'latest', title: 'Go to the latest version', enabled: () => open && writing && h.head.id !== h.size - 1, run: () => link?.land(h.size - 1) },
    { id: 'bookmark', title: 'Bookmark this version', keys: KEYS.bookmark, enabled: () => writable, run: () => ask({ what: 'bookmark', version: mode === 'compare' ? onMap : h.head.id }) },
    { id: 'line', title: 'Rename this branch', enabled: () => writable, run: () => ask({ what: 'line', line: h.lineOf(mode === 'compare' ? onMap : h.head.id) }) },
    { id: 'compare', title: mode === 'compare' ? 'Stop comparing' : 'Compare versions', keys: KEYS.compare, enabled: () => open, run: () => (mode === 'compare' ? stop() : start('compare')) },
    { id: 'search', title: 'Search through time', keys: KEYS.search, enabled: () => open, run: () => start('search') },
    { id: 'ages', title: settings.ages ? 'Hide word ages' : 'Show word ages', keys: KEYS.ages, enabled: () => open && writing, run: () => changeSettings({ ages: !settings.ages }) },
    { id: 'merge', title: 'Merge a branch', enabled: () => writable && mode !== 'merge', run: () => start('merge') },
    { id: 'previous', title: `Previous ${steps}`, keys: KEYS.previous, enabled: () => !writing, run: () => stepper.current?.go(-1) },
    { id: 'next', title: `Next ${steps}`, keys: KEYS.next, enabled: () => !writing, run: () => stepper.current?.go(1) },
    { id: 'map', title: mapOpen ? 'Hide the map' : 'Show the map', keys: KEYS.map, enabled: () => true, run: toggleMap },
    { id: 'text', title: 'Download this version as text', enabled: () => open, run: saveText },
    { id: 'file', title: 'Download the whole history', enabled: () => open, run: () => void saveFile() },
    { id: 'hood', title: 'Look under the hood', enabled: () => open, run: () => leaveFor(`/under-the-hood?doc=${session.id}`) },
    { id: 'settings', title: 'Settings', enabled: () => true, run: () => setSettingsOpen(true) },
    { id: 'documents', title: 'All documents', enabled: () => true, run: leave },
  ]
  function next(): number | null {
    return h.children(h.head.id).find((c) => h.parent(c) === h.head.id) ?? null
  }

  const latest = useRef(commands)
  const stopRef = useRef(stop)
  stopRef.current = stop
  latest.current = commands
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matches(e, KEYS.palette)) {
        e.preventDefault()
        return setPalette((p) => !p)
      }
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      if (document.querySelector('[role=dialog]')) return
      const c = latest.current.find((x) => x.keys && matches(e, x.keys))
      if (!c || (field && (c.id === 'undo' || c.id === 'redo'))) return
      if (STEPS.includes(c.id) && !c.enabled()) return // these keys have other uses in the text
      e.preventDefault()
      if (c.enabled()) c.run()
    }
    // Last in line: a drag on the map, a menu or a dialog uses Escape first.
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && !document.querySelector('[role=dialog]')) stopRef.current()
    }
    addEventListener('keydown', onKey, true)
    addEventListener('keydown', onEscape)
    return () => {
      removeEventListener('keydown', onKey, true)
      removeEventListener('keydown', onEscape)
    }
  }, [])

  /** After a dialog closes. Outside writing, focus goes back to where it was. */
  const toText = useCallback((e: Event) => {
    if (mode !== 'write') return
    e.preventDefault()
    link?.focus()
  }, [link, mode])

  if (phase === 'missing') {
    return <Stuck title="This document isn’t on this device">It may have been deleted, or written in another browser. Rootline keeps documents only where they were written.</Stuck>
  }
  if (phase === 'unreadable') {
    return (
      <Stuck title="This document can’t be opened" actions={<Button onClick={async () => download('document-data.json', await storage().rescued(session.id), 'application/json')}><Download size={16} />Download its raw data</Button>}>
        Its stored data is damaged ({view.problem}). Nothing has been deleted.
      </Stuck>
    )
  }
  if (phase === 'blocked') {
    return <Stuck title="Rootline can’t reach its storage" actions={<><Button onClick={() => location.reload()}>Try again</Button><Button onClick={async () => download('document-data.json', await storage().rescued(session.id), 'application/json')}>Download its raw data</Button></>}>Your browser may be blocking storage for this site, or the disk may be full. ({view.problem})</Stuck>
  }

  const run = (id: string) => commands.find((c) => c.id === id)!.run()
  const old = writable && writing && shown === h.head.id && h.children(shown).some((c) => h.parent(c) === shown)
  return (
    <div className="flex h-full flex-col" style={{ '--text-size': `${settings.textSize}px` } as React.CSSProperties}>
      <header className="flex items-center gap-1 border-b border-line bg-sheet px-2 py-1.5 sm:gap-2 sm:px-3">
        <Tip text="All documents"><Button kind="quiet" icon aria-label="All documents" onClick={leave}><ArrowLeft size={18} /></Button></Tip>
        <h1 className="sr-only">{title || 'Opening a document'}</h1>
        <Title key={title} title={title} disabled={!writable} onRename={(t) => session.rename(t)} />
        <span role="status" className="shrink-0 text-sm text-soft" data-testid="save">{open ? STATUS[save] : 'Opening'}</span>
        <div className="ml-auto flex">
          <div className="mr-1 hidden lg:flex">
            <Tip text={keysFor(KEYS.compare)}><Button kind="quiet" aria-pressed={mode === 'compare'} disabled={!open} onClick={() => run('compare')} className="aria-pressed:bg-line/60"><Columns2 size={16} />Compare</Button></Tip>
            <Tip text={keysFor(KEYS.search)}><Button kind="quiet" aria-pressed={mode === 'search'} disabled={!open} onClick={() => (mode === 'search' ? stop() : run('search'))} className="aria-pressed:bg-line/60"><Search size={16} />Search time</Button></Tip>
            <Tip text={keysFor(KEYS.ages)}><Button kind="quiet" aria-pressed={settings.ages} disabled={!open || !writing} onClick={() => run('ages')} className="aria-pressed:bg-line/60"><Clock size={16} />Word ages</Button></Tip>
          </div>
          <div className="lg:hidden">
            <Menu trigger={<Button kind="quiet" icon aria-label="Time tools" title="Time tools" disabled={!open}><HistoryIcon size={17} /></Button>}>
              {['compare', 'search', 'ages', 'merge'].map((id) => commands.find((c) => c.id === id)!).map((c) => <MenuItem key={c.id} disabled={!c.enabled()} onSelect={c.run}>{c.title}</MenuItem>)}
              <MenuItem className="sm:hidden" onSelect={() => setSettingsOpen(true)}>Settings</MenuItem>
            </Menu>
          </div>
          <Menu trigger={<Button kind="quiet" icon aria-label="Download" title="Download" disabled={!open}><Download size={17} /></Button>}>
            <MenuItem onSelect={saveText}>This version as text</MenuItem>
            <MenuItem onSelect={() => void saveFile()}>The whole history</MenuItem>
            {view.aside > 0 && <MenuItem onSelect={() => void saveAside()}>Versions set aside as damaged</MenuItem>}
          </Menu>
          <Tip text={mapOpen ? 'Hide the map' : 'Show the map'}><Button kind="quiet" icon aria-label="Map" aria-pressed={mapOpen} onClick={toggleMap}><PanelBottom size={17} /></Button></Tip>
          <Tip text="Settings"><Button kind="quiet" icon className="max-sm:hidden" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Gear size={17} /></Button></Tip>
          <Button kind="quiet" onClick={() => setPalette(true)} className="px-2"><CommandIcon size={16} /><span className="sr-only">Commands</span><kbd className="hidden font-sans text-sm text-soft sm:inline">{keysFor(KEYS.palette)}</kbd></Button>
        </div>
      </header>

      {phase === 'locked' && (
        <Notice actions={view.available && <Button onClick={() => session.takeOver()}>Edit here</Button>}>
          {view.available ? 'The other tab has closed this document. You can edit it here now.' : 'This document is open in another tab, so it’s read-only here. Close it there to edit here.'}
        </Notice>
      )}
      {open && !damageSeen && (view.report?.dropped ?? 0) > 0 && (
        <Notice
          tone="problem"
          actions={<>
            <Button onClick={() => void saveAside()}>Download them</Button>
            <Button onClick={() => setDamageSeen(true)}>Dismiss</Button>
          </>}
        >
          {plural(view.report!.dropped, 'damaged version')} could not be read and {view.report!.dropped === 1 ? 'was' : 'were'} set aside. Everything up to version {view.report!.kept - 1} is here.
        </Notice>
      )}
      {save === 'failed' && (
        <Notice tone="problem" actions={<><Button onClick={() => void session.retry()}>Retry</Button><Button onClick={saveCopy}>Download a copy</Button></>}>
          Could not save ({view.problem}). You can keep writing; Rootline will keep trying.
        </Notice>
      )}
      {save === 'deleted' && (
        <Notice tone="problem" actions={<Button onClick={() => void keepCopy()}>Keep it as a new document</Button>}>
          This document was deleted in another tab. What you see here is no longer saved. {oops && <strong className="font-semibold">{oops}</strong>}
        </Notice>
      )}

      <main className="flex min-h-0 flex-1 flex-col bg-sheet lg:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
        <div className="h-full" inert={!writing}>
          <Editor session={session} phase={phase} early={view.previewText} onLink={setLink} onShown={setShown} />
        </div>
        {mode === 'compare' && open && (
          <div className="absolute inset-0 z-10"><Compare history={h} revision={view.revision} ends={ends} onEnds={setEnds} onClose={stop} stepper={stepper} /></div>
        )}
        {mode === 'merge' && writable && (
          <div className="absolute inset-0 z-10">
            <Merge
              history={h} revision={view.revision} branches={branches} theirs={source} onTheirs={setTheirs} choices={choices} onChoices={setChoices} onClose={stop} stepper={stepper}
              onMerge={(from, resolutions) => {
                h.merge(h.head.id, from, resolutions)
                session.changed()
                link?.land(h.head.id)
                setMode('write')
              }}
            />
          </div>
        )}
        {old && (
          <div role="status" className="absolute inset-x-0 bottom-3 mx-auto flex w-fit max-w-[94%] items-center gap-3 rounded-panel border border-line bg-sheet py-1.5 pr-1.5 pl-4 shadow-float">
            <span>You’re at version {shown}. Typing here starts a new branch.</span>
            <Button onClick={() => { link?.land(h.size - 1); link?.focus() }}>Back to latest</Button>
          </div>
        )}
        </div>
        {mode === 'search' && open && (
          <SearchPanel
            history={h} revision={view.revision} initial={searchFor.current} box={searchBox} onFound={setFound} onClose={stop}
            onGo={(version, place) => link?.goTo(version, place.from, place.to)}
          />
        )}
      </main>

      {ages && writing && (
        <section aria-label="Age of a word" data-testid="word" className="flex h-11 shrink-0 items-center gap-x-3 border-t border-line bg-sheet px-4">
          {word && word.version < h.size ? (
            <>
              <span className="min-w-0 truncate"><strong className="font-semibold">“{word.word}”</strong>{' '}
                Version {word.version}, {when(h.version(word.version).updatedAt)}, <span style={{ color: lineColour(h, h.lineOf(word.version)) }}>{h.lineName(h.lineOf(word.version))}</span>
              </span>
              <Button className="ml-auto shrink-0" disabled={word.version === shown} onClick={() => { link?.land(word.version); link?.focus() }}>Go to it</Button>
            </>
          ) : <span className="truncate text-soft">Point at a word to see when it was written.</span>}
        </section>
      )}

      {mapOpen && (
        <Dock height={settings.mapHeight}>
          {open && link && (
            <LineMap
              history={h} revision={view.revision} shown={onMap} marks={marks} target={mode === 'compare' ? compareTarget : mode === 'merge' ? mergeTarget : writeTarget}
              actions={writable && <>
                {mode !== 'merge' && <Tip text="Merge a branch"><Button kind="quiet" icon aria-label="Merge a branch" onClick={() => run('merge')}><GitMerge size={16} /></Button></Tip>}
                <Tip text="Rename this branch"><Button kind="quiet" icon aria-label="Rename this branch" onClick={() => ask({ what: 'line', line: h.lineOf(onMap) })}><Pencil size={15} /></Button></Tip>
                <Tip text={`Bookmark this version (${keysFor(KEYS.bookmark)})`}><Button kind="quiet" icon aria-label="Bookmark this version" onClick={() => ask({ what: 'bookmark', version: onMap })}><Bookmark size={16} /></Button></Tip>
              </>}
            />
          )}
        </Dock>
      )}

      <Palette open={palette} commands={commands} onClose={() => setPalette(false)} onCloseAutoFocus={toText} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Dialog
        open={leaving !== null} onClose={() => setLeaving(null)} title="Stop merging?" description="What you chose for the conflicts will be lost. The document stays as it is."
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          if (mode === 'merge') document.querySelector<HTMLElement>('[aria-label="Merge result"]')?.focus()
        }}
      >
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setLeaving(null)}>Keep merging</Button>
          <Button kind="primary" onClick={() => { const next = leaving!; setLeaving(null); if (next.to === 'elsewhere') go(next.address); else start(next.to, true) }}>Stop</Button>
        </div>
      </Dialog>
      {asking?.what === 'line' && (
        <NameDialog
          title="Rename this branch" label="Branch name" value={h.lineName(asking.line)} note="Leave it empty to go back to the standard name." onClose={() => ask(null)} onCloseAutoFocus={toText}
          onSave={(name) => { h.nameLine(asking.line, name); session.changed() }}
        />
      )}
      {asking?.what === 'bookmark' && (
        <NameDialog
          title={`Bookmark version ${asking.version}`} label="Bookmark name" value={h.version(asking.version).label ?? ''} note={h.version(asking.version).label ? 'Leave it empty to remove the bookmark.' : undefined}
          onClose={() => ask(null)} onCloseAutoFocus={toText}
          onSave={(name) => {
            if (name.trim()) h.bookmark(asking.version, name)
            else h.unbookmark(asking.version)
            session.changed()
          }}
        />
      )}
    </div>
  )
}

/** Commands for moving inside a mode. */
const STEPS = ['previous', 'next']

const STATUS: Record<SessionView['save'], string> = { saving: 'Saving', saved: 'Saved on this device', failed: 'Could not save', deleted: 'Deleted in another tab' }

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
      aria-label="Document title" value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          e.preventDefault() // it belongs to this field, not to what is open below
          setText(title)
        }
      }}
      className="h-9 min-w-16 max-w-[40vw] truncate rounded-control px-2 font-semibold field-sizing-content hover:bg-bg focus:bg-bg"
    />
  )
}

function NameDialog({ title, label, value, note, onSave, onClose, onCloseAutoFocus }: {
  title: string; label: string; value: string; note?: string | undefined; onSave(v: string): void; onClose(): void; onCloseAutoFocus(e: Event): void
}) {
  const [text, setText] = useState(value)
  return (
    <Dialog open onClose={onClose} title={title} onCloseAutoFocus={onCloseAutoFocus}>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); onSave(text); onClose() }}>
        <Input aria-label={label} value={text} maxLength={60} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
        {note && <p className="mt-2 text-sm text-soft">{note}</p>}
        <div className="mt-4 flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" kind="primary">Save</Button></div>
      </form>
    </Dialog>
  )
}

/** The map's panel. Its top edge can be dragged, or moved with the arrow keys. */
function Dock({ height, children }: { height: number; children: ReactNode }) {
  const [least, most] = LIMITS.mapHeight
  const start = useRef<{ y: number; height: number } | null>(null)
  const set = (v: number) => changeSettings({ mapHeight: Math.round(Math.min(most, Math.max(least, v))) })
  return (
    <section aria-label="History map" className="relative shrink-0 border-t border-line bg-bg" style={{ height }}>
      <div
        role="separator" aria-label="Map height" aria-orientation="horizontal" aria-valuenow={height} aria-valuemin={least} aria-valuemax={most} tabIndex={0}
        className="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize touch-none hover:bg-action/40 focus-visible:bg-action/40"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { y: e.clientY, height } }}
        onPointerMove={(e) => { if (start.current) set(start.current.height + start.current.y - e.clientY) }}
        onPointerUp={() => { start.current = null }}
        onPointerCancel={() => { start.current = null }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          set(height + (e.key === 'ArrowUp' ? 20 : -20))
        }}
      />
      {children}
    </section>
  )
}

function Stuck({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="mx-auto flex h-full max-w-lg flex-col justify-center gap-3 p-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-soft">{children}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Link href="/app" className="inline-flex h-9 items-center rounded-control bg-action px-3 font-semibold text-on">See your documents</Link>
        {actions}
      </div>
    </main>
  )
}
