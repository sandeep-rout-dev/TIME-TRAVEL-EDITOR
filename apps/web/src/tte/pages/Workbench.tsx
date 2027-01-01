import { openSearchPanel } from '@codemirror/search'
import { exportProject, type FileForm, gzip, lineStarts } from '@rootline/core'
import { Clapperboard, Code2, Columns2, Diamond, Diff, Ellipsis, Files, GitMerge, History as Past, MessageCircleQuestionMark, PanelLeft, PanelRight, Play, Search, Settings as Gear, Square } from 'lucide-react'
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'wouter'
import { download, outside, plural } from '../../ui/files.ts'
import { readText } from '../../engine/host.ts'
import { enterAs, leave, setUnfinished } from '../../engine/registry.ts'
import type { SaveState } from '../../engine/session.ts'
import { type Command, KEYS, type Keys, keysFor, matches } from '../../features/commands.ts'
import { useWide } from '../../ui/basic.tsx'
import { Menu, MenuItem, Notice, Tip } from '../../ui/index.tsx'
import { Compare, type Ends } from '../compare/Compare.tsx'
import { type Choices, finished, Merge } from '../compare/Merge.tsx'
import { projects } from '../engine/client.ts'
import { ProjectSession } from '../engine/session.ts'
import { languageOf } from '../editor/languages.ts'
import { firstFile, Workspace } from '../editor/workspace.ts'
import { chosen } from '../files/intake.ts'
import type { Row } from '../files/tree.ts'
import { zip } from '../files/zip.ts'
import type { TimeHit } from '../files/useTimeSearch.ts'
import { moment } from '../format.ts'
import { Explorer, type Naming } from '../parts/Explorer.tsx'
import { FileSearch } from '../parts/FileSearch.tsx'
import { Finder } from '../parts/Finder.tsx'
import { HistoryPanel, type HistoryTab, tipOf } from '../parts/HistoryPanel.tsx'
import { LayerBar, LayerMenu } from '../parts/LayerBar.tsx'
import { Mark } from '../parts/Logo.tsx'
import { NameDialog } from '../parts/NameDialog.tsx'
import { Grip, Panes, pathOf } from '../parts/Panes.tsx'
import { SettingsDialog } from '../parts/SettingsDialog.tsx'
import { OutputPanel } from '../run/OutputPanel.tsx'
import { mainFile, useRun, useWarm } from '../run/useRun.ts'
import { Moments } from '../studio/Moments.tsx'
import { StudioBar, studioView } from '../studio/StudioBar.tsx'
import { LAYERS } from '../editor/layers.ts'
import { changeSettings, getSettings, LIMITS, useSettings } from '../settings.ts'
import { describe } from '../timeline/describe.ts'
import { Steps } from '../timeline/steps.ts'
import { Timeline } from '../timeline/Timeline.tsx'
import { usePlayer } from '../timeline/usePlayer.ts'

const Views = lazy(() => import('../studio/Views.tsx'))

const STATUS: Record<SaveState, string> = { saving: 'Saving', saved: 'Saved on this device', failed: 'Could not save', deleted: 'Deleted in another tab' }

export function WorkbenchPage({ id, rest }: { id: string; /** What the address has after the project. */ rest?: string | undefined }) {
  const [open, setOpen] = useState<{ workspace: Workspace; session: ProjectSession } | null>(null)
  useEffect(() => {
    const session = enterAs(id, () => ProjectSession.open(projects(), id, { coalesce: { pauseMs: getSettings().pause * 1000 } }))
    const w = new Workspace(session)
    setOpen({ workspace: w, session })
    return () => {
      w.stop()
      leave(session)
    }
  }, [id])
  return open && open.session.id === id ? <Workbench key={id} {...open} rest={rest} /> : null
}

type Side = 'files' | 'search'
type PhoneView = Side | 'code' | 'time'
type Asking = { what: 'snapshot'; entry: number } | { what: 'line'; line: number } | null
interface Toast {
  text: string
  /** Takes back exactly what the message is about, or is not offered any more. */
  undo?: { after: number; otherwise?: () => void }
}

function Workbench({ workspace, session, rest }: { workspace: Workspace; session: ProjectSession; rest: string | undefined }) {
  const view = useSyncExternalStore(session.subscribe, session.getView)
  const { layout, files, absent, viewing, layer, revision } = useSyncExternalStore(workspace.subscribe, workspace.getView)
  const settings = useSettings()
  const wide = useWide(768)
  const [, go] = useLocation()
  /** The Studio is this page with other parts around the same project, so nothing is loaded twice or lost. */
  const studio = studioView(rest)
  const toEditor = () => { if (studio) go(`/app/${session.id}`) }
  const leaveStudio = () => {
    toEditor()
    if (wide) setTimeout(() => workspace.focus())
  }
  /** The file that Code DNA and Versions show. The tabs of the editor stay as they are. */
  const [explored, explore] = useState<number | null>(null)
  const toStudio = (v: string) => go(`/app/${session.id}/studio${v === 'replay' ? '' : `/${v}`}`, { replace: studio !== null })
  const [side, setSide] = useState<Side>('files')
  const [phoneView, setPhoneView] = useState<PhoneView>('code')
  const [mode, setMode] = useState<'write' | 'compare' | 'merge'>('write')
  const [ends, setEnds] = useState<Ends>({ a: 0, b: 0, active: 'a' })
  const [theirs, setTheirs] = useState<number | null>(null)
  const [choices, setChoices] = useState<{ at: string; made: Choices }>({ at: '', made: new Map() })
  const [tab, setTab] = useState<HistoryTab>('changes')
  const [asking, ask] = useState<Asking>(null)
  const [only, setOnly] = useState<number | null>(null)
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
  /** Nothing in the past can be changed, only looked at. */
  const editable = writable && !viewing
  const { project } = session
  const title = view.meta?.title ?? ''
  const active = workspace.fileIn(layout.focused)
  const sideOpen = wide ? settings.sideOpen ?? true : phoneView === 'files' || phoneView === 'search'
  const shownSide: Side = wide ? side : phoneView === 'search' ? 'search' : 'files'
  const showSide = (yes: boolean, which: Side = shownSide) => {
    toEditor()
    setSide(which)
    if (wide) changeSettings({ sideOpen: yes })
    else setPhoneView(yes ? which : 'code')
  }
  const infoOpen = wide ? settings.infoOpen ?? innerWidth >= 1200 : phoneView === 'time'

  // Drawn again at most a few times a second while someone types.
  const history = useThrottled(view.revision, 250)
  const steps = useMemo(() => new Steps(project), [project, history])
  const head = project.head.id
  const { shown } = workspace
  const look = useStable((entry: number) => { if (open) workspace.show(entry, steps.since(entry)) })
  useEffect(() => { workspace.setSteps(steps) }, [workspace, steps])
  useEffect(() => {
    if (!studio) explore(null)
    else if (open && explored === null) explore(active ?? firstFile(project))
  }, [studio, open, explored, active, project])
  /** While comparing, the timeline moves one of the ends. */
  const move = useStable((entry: number) => (mode === 'compare' ? setEnds((e) => ({ ...e, [e.active]: entry })) : look(entry)))
  const at = mode === 'compare' ? ends[ends.active] : shown
  const player = usePlayer(steps, at, move)
  const stopPlaying = () => player.play(0)
  /** The end of the branch on screen. */
  const tip = useMemo(() => (project.lineOf(shown) === project.lineOf(head) || project.isAncestor(shown, head) ? head : tipOf(project, project.lineOf(shown))), [project, history, shown, head])
  const [mainChoice, chooseMain] = useState<number | null>(null)
  const [outOpen, setOutOpen] = useState(false)
  const runner = useRun({ project, writable, save: () => session.flush(), changed: () => session.changed() })
  const main = useMemo(() => (open ? mainFile(project, shown, mainChoice, active) : null), [project, history, open, shown, mainChoice, active])
  useWarm(main !== null)
  /** For each entry that was run, how it ended the last time. */
  const ran = useMemo(() => new Map(project.runs.map((r) => [r.entry, r.ok])), [project, history])
  const badges = useMemo(() => {
    if (!viewing || viewing.since === null) return null
    return new Map(project.compare(viewing.since, viewing.entry).map((c) => [c.file, !c.before ? 'new' : c.before.path !== c.after?.path ? 'renamed' : 'changed']))
  }, [project, viewing?.entry, viewing?.since])

  useEffect(() => { document.title = title ? `${title}${studio ? ' · Studio' : ''} · TTE` : 'TTE' }, [title, studio])
  useEffect(() => { if (open) workspace.attach() }, [workspace, phase === 'loading', project])
  useEffect(() => { workspace.reconfigure() }, [workspace, writable])
  useEffect(() => { workspace.setWrap(settings.wrap) }, [workspace, settings.wrap])
  useEffect(() => { project.configure({ pauseMs: settings.pause * 1000 }) }, [project, settings.pause])
  useEffect(() => { if (open && wide) workspace.focus() }, [workspace, open])
  useEffect(() => {
    workspace.onRefused = () => setToast({ text: 'This moment is only being looked at. Choose “Branch from here” to go on from it, or go back to live.' })
    return () => { workspace.onRefused = null }
  }, [workspace])
  // Two editors do not fit on a phone. Every tab is kept.
  useEffect(() => { if (open && !wide) workspace.merge() }, [workspace, open, wide])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast])

  const opened = (file: number) => {
    workspace.open(file)
    setPhoneView('code')
    if (mode !== 'write') setMode('write')
  }
  const name = (n: Naming) => {
    showSide(true, 'files')
    setNaming(n)
  }
  const search = () => {
    const text = workspace.selected()
    showSide(true, 'search')
    askSearch({ text })
  }
  const remove = (files: number[], what: string) => {
    const before = project.head.id
    workspace.remove(files)
    setToast({ text: `Deleted ${what}. It stays in the history.`, undo: { after: project.head.id, otherwise: () => restore(before, files) } })
  }
  const rename = (row: Row, path: string) => { workspace.act((p) => (row.kind === 'file' ? p.rename(row.file, path) : p.moveFolder(row.path, path))) }
  const add = async (picked: File[]) => {
    const { take, left } = chosen(picked.map((f) => ({ path: f.name, size: f.size, from: f })))
    const out = [...left]
    const texts: { path: string; text: string; form: FileForm }[] = []
    for (const f of take) {
      try {
        if (project.find(f.path) !== null) throw new RangeError()
        texts.push({ path: f.path, ...readText(new Uint8Array(await f.from.arrayBuffer())) })
      } catch {
        out.push(f.path)
      }
    }
    try {
      if (texts.length > 0) {
        opened(workspace.act((p) => {
          const made = p.createMany(texts.map((t) => [t.path, t.text]))
          made.forEach((file, i) => p.setForm(file, texts[i]!.form))
          return made
        })[0]!)
      }
      if (out.length > 0) setToast({ text: `Not added, because the name is taken, or it is not text or too large: ${out.join(', ')}` })
    } catch (e) {
      setToast({ text: `Could not add the files: ${e instanceof Error ? e.message : e}.` })
    }
  }
  /** The files as they are at the moment shown. */
  const saveZip = () => download(`${title}.zip`, zip(project.files(shown).map((f) => [f.path, outside(project.text(f.file, shown), project.form(f.file))] as const)), 'application/zip')
  /** From the page's own copy, so it is complete even when saving is the problem. */
  const saveFile = async () => download(`${title}.tte`, await gzip(exportProject(project, title)))
  const saveOne = () => { if (active !== null && project.version(shown).tree.get(active)) download(pathOf(project, active, shown).split('/').at(-1)!, outside(project.text(active, shown), project.form(active))) }
  const saveAside = async () => download(`${title} set aside.json`, await projects().rescued(session.id), 'application/json')

  // ------------------------------------------------------------ time
  const goLive = (focus = true) => {
    stopPlaying()
    workspace.live()
    if (focus) workspace.focus()
  }
  const branch = (entry: number) => {
    stopPlaying()
    const forks = project.children(entry).length > 0
    workspace.goLive(entry)
    if (!studio || studio === 'replay') workspace.focus()
    setToast({ text: forks ? `You work from ${moment(project.version(entry).updatedAt)} now. Your next change starts a branch.` : `You work on ${project.lineName(project.lineOf(entry))} now.` })
  }
  const restore = (entry: number, only?: number[]) => {
    stopPlaying()
    const before = project.head.id
    try {
      workspace.restore(entry, only)
      setToast(project.head.id === before ? { text: 'It is like that already.' } : { text: 'Restored as a new step. What came after is still in the history.', undo: { after: project.head.id } })
    } catch (e) {
      setToast({ text: `Could not restore: ${e instanceof Error ? e.message : e}.` })
    }
  }
  const compare = (a?: number) => {
    toEditor()
    stopPlaying()
    const from = a ?? viewing?.entry ?? project.bookmarks().findLast((b) => b.id !== head && project.isAncestor(b.id, head))?.id ?? steps.since(head) ?? 0
    workspace.live()
    setEnds({ a: from, b: head, active: 'a' })
    setMode('compare')
    setPhoneView('code')
  }
  const branches = mode === 'merge' ? project.lines().map((l) => tipOf(project, l)).filter((t) => !project.contains(head, t)).map((tip) => ({ tip, name: project.lineName(project.lineOf(tip)) })).toReversed() : []
  const source = branches.some((b) => b.tip === theirs) ? theirs : branches[0]?.tip ?? null
  const plan = useMemo(() => (mode === 'merge' && writable && source !== null ? project.planMerge(source) : null), [mode, writable, project, head, source])
  const made = choices.at === `${head} ${source}` ? choices.made : NO_CHOICES
  const merge = (tip?: number) => {
    toEditor()
    stopPlaying()
    workspace.live()
    project.seal()
    if (tip !== undefined) setTheirs(tip)
    setMode('merge')
    setPhoneView('code')
  }
  const carryOut = () => {
    workspace.act((p) => p.merge(plan!, finished(plan!, made)))
    setMode('write')
    setToast({ text: `Merged ${project.lineName(project.lineOf(plan!.theirs))}.`, undo: { after: project.head.id } })
    workspace.focus()
  }
  const halfMerged = mode === 'merge' && made.size > 0
  useEffect(() => {
    setUnfinished(halfMerged)
    return () => setUnfinished(false)
  }, [halfMerged])
  const runNow = (file = main) => {
    stopPlaying()
    setOutOpen(true)
    toEditor()
    if (file !== null) void runner.run(shown, file)
  }
  /** Shows a line as it was at an entry. */
  const goToLine = (entry: number, file: number, line: number) => {
    stopPlaying()
    setMode('write')
    setPhoneView('code')
    look(entry)
    const text = project.text(file, entry)
    const from = lineStarts(text)[line - 1]
    if (from === undefined) return
    const end = text.indexOf('\n', from)
    workspace.goTo(file, from, end === -1 ? text.length : end)
    workspace.focus()
  }
  const showHit = (h: TimeHit) => {
    workspace.show(h.entry, steps.since(h.entry))
    if (h.place && project.version(h.entry).tree.get(h.file)) {
      workspace.open(h.file)
      workspace.goTo(h.file, h.place.from, h.place.to)
    }
    setMode('write')
    setPhoneView('code')
  }
  const showInfo = (yes: boolean) => (toEditor(), wide ? changeSettings({ infoOpen: yes }) : setPhoneView(yes ? 'time' : 'code'))
  const openInfo = (t: HistoryTab) => {
    setTab(t)
    showInfo(true)
  }

  const enterStudio = (v = 'replay') => {
    setMode('write')
    toStudio(v)
  }
  const layered = (l: typeof layer) => {
    if (studio && studio !== 'replay') toStudio('replay')
    setMode('write')
    workspace.setLayer(l)
  }

  const split = layout.panes.length > 1
  const commands: Command[] = [
    { id: 'undo', title: 'Undo', keys: KEYS.undo, enabled: () => editable && head !== 0, run: () => workspace.undo() },
    { id: 'redo', title: 'Redo', keys: KEYS.redo, enabled: () => editable && project.children(head).length > 0, run: () => workspace.redo() },
    { id: 'create', title: 'New file', keys: KEYS.create, enabled: () => editable, run: () => name({ what: 'new', value: '' }) },
    { id: 'add', title: 'Add files from this device', enabled: () => editable, run: () => adding.current!.click() },
    { id: 'find', title: 'Find and replace in this file', keys: KEYS.find, enabled: () => active !== null, run: () => workspace.run(openSearchPanel) },
    { id: 'search', title: 'Search in all files', keys: KEYS.search, enabled: () => open, run: search },
    { id: 'back', title: 'Look one change back', keys: KEYS.back, enabled: () => open && mode !== 'merge', run: () => { const to = steps.go(at, -1); if (to !== null) move(to) } },
    { id: 'forward', title: 'Look one change forward', keys: KEYS.forward, enabled: () => open && mode !== 'merge', run: () => { const to = steps.go(at, 1); if (to !== null) move(to) } },
    { id: 'play', title: player.playing ? 'Stop playing' : 'Play the history', enabled: () => open && project.size > 1, run: () => player.play(player.playing ? 0 : 1) },
    { id: 'live', title: 'Back to live', enabled: () => viewing !== null, run: () => goLive() },
    { id: 'newest', title: 'Work on the newest step', enabled: () => writable && head !== project.size - 1, run: () => branch(project.size - 1) },
    { id: 'restore', title: 'Restore the moment shown', enabled: () => writable && viewing !== null, run: () => restore(shown) },
    { id: 'branch', title: 'Branch from the moment shown', enabled: () => writable && viewing !== null, run: () => branch(shown) },
    { id: 'snapshot', title: viewing ? 'Name the moment shown' : 'Take a snapshot', keys: KEYS.snapshot, enabled: () => writable, run: () => ask({ what: 'snapshot', entry: at }) },
    { id: 'compare', title: mode === 'compare' ? 'Stop comparing' : 'Compare moments', keys: KEYS.compare, enabled: () => open, run: () => (mode === 'compare' ? setMode('write') : compare()) },
    { id: 'merge', title: 'Merge a branch', enabled: () => writable, run: () => merge() },
    { id: 'line', title: 'Rename this branch', enabled: () => writable, run: () => ask({ what: 'line', line: project.lineOf(at) }) },
    { id: 'run', title: runner.running ? 'Stop running' : viewing ? 'Run this moment' : 'Run', keys: KEYS.run, enabled: () => open && (runner.running || main !== null), run: () => (runner.running ? runner.stop() : runNow()) },
    { id: 'runfile', title: 'Run this file', enabled: () => open && active !== null && mainFile(project, shown, active, null) === active, run: () => { chooseMain(active); runNow(active) } },
    { id: 'output', title: outOpen ? 'Hide the output' : 'Show the output', enabled: () => open, run: () => { toEditor(); setOutOpen(!outOpen) } },
    { id: 'studio', title: studio ? 'Back to the editor' : 'Open the Studio', keys: KEYS.studio, enabled: () => open, run: () => (studio ? leaveStudio() : enterStudio()) },
    ...LAYERS.filter(([k]) => k !== 'none').map(([k, text]): Command => ({ id: k, title: layer === k ? `Hide: ${text}` : `Show: ${text}`, enabled: () => open && active !== null, run: () => layered(layer === k ? 'none' : k) })),
    { id: 'history', title: infoOpen ? 'Hide the history panel' : 'Show the history panel', keys: KEYS.history, enabled: () => true, run: () => showInfo(!infoOpen) },
    { id: 'ask', title: 'Ask about the history', enabled: () => open, run: () => { openInfo('ask'); setTimeout(() => document.querySelector<HTMLElement>('.ask input')?.focus()) } },
    { id: 'timeline', title: settings.timeOpen ? 'Hide the timeline' : 'Show the timeline', keys: KEYS.timeline, enabled: () => true, run: () => changeSettings({ timeOpen: !settings.timeOpen }) },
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
    { id: 'hood', title: 'Look under the hood', enabled: () => open, run: () => go(`/under-the-hood?project=${session.id}`) },
    { id: 'projects', title: 'All projects', enabled: () => true, run: () => go('/app') },
  ]
  const latest = useRef(commands)
  latest.current = commands
  const escape = useRef(() => {})
  escape.current = () => { if (studio) { if (player.playing) stopPlaying(); else leaveStudio() } else if (mode !== 'write') setMode('write'); else if (viewing) goLive() }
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
      else if (c.id === 'undo' || c.id === 'redo') workspace.refuse()
    }
    // Last in line: the editor, a menu or a dialog uses Escape first.
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && !document.querySelector('[role=dialog]')) escape.current()
    }
    addEventListener('keydown', onKey, true)
    addEventListener('keydown', onEscape)
    return () => {
      removeEventListener('keydown', onKey, true)
      removeEventListener('keydown', onEscape)
    }
  }, [])
  const run = (id: string) => () => { const c = commands.find((x) => x.id === id)!; if (c.enabled()) c.run() }
  const item = (id: string) => { const c = commands.find((x) => x.id === id)!; return <MenuItem key={id} disabled={!c.enabled()} onSelect={() => setTimeout(c.run, 0)}><span className="mr-auto">{c.title}</span>{c.keys && <kbd className="pl-6 max-sm:hidden">{keysFor(c.keys)}</kbd>}</MenuItem> }

  const openedNow = useStable(opened)
  const createNow = useStable((path: string) => { workspace.create(path); setPhoneView('code') })
  const renameNow = useStable(rename)
  const removeNow = useStable(remove)
  const addNow = useStable(run('add'))
  const lookNow = useStable((entry: number, file?: number) => {
    stopPlaying()
    setMode('write')
    look(entry)
    if (file !== undefined && project.version(entry).tree.get(file)) workspace.open(file)
    setPhoneView('code')
  })

  useEffect(() => {
    workspace.onLook = lookNow
    return () => { workspace.onLook = null }
  }, [workspace, lookNow])

  /** Goes to a moment without leaving the view. */
  const browse = useStable((entry: number) => { stopPlaying(); look(entry) })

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
    showSide(!same, s)
  }
  const report = view.report
  const damaged = (report?.dropped ?? 0) + (report?.files.length ?? 0) > 0

  return (
    <div className={`tte ${studio ? 'studio' : ''}`} style={{ '--code-size': `${settings.codeSize}px` } as React.CSSProperties}>
      {studio ? <StudioBar title={title} view={studio} onView={toStudio} onClose={leaveStudio} /> : <header className="top">
        <Link href="/app" aria-label="All projects" title="All projects"><Mark /></Link>
        <h1 className="sr-only">{title || 'Opening a project'}</h1>
        <Title key={title} title={title} disabled={!writable} onRename={(t) => session.rename(t)} />
        {active !== null && <span className="crumb" aria-hidden="true">/ {pathOf(project, active, shown)}</span>}
        <button type="button" className="finder" onClick={() => setFinder(true)}><Search size={14} /><span>Files and commands</span><kbd aria-hidden="true">{keysFor(KEYS.finder)}</kbd></button>
        {main !== null && <Tip text={`${runner.running ? 'Stop' : viewing ? 'Run the code of this moment' : `Run ${pathOf(project, main, shown)}`} (${keysFor(KEYS.run)})`}><button type="button" className="b small run" onClick={run('run')}>{runner.running ? <Square size={12} /> : <Play size={13} />}<span>{runner.running ? 'Stop' : 'Run'}</span></button></Tip>}
        <Tip text={`${sideOpen ? 'Hide' : 'Show'} the side panel (${keysFor(KEYS.side)})`}><button type="button" className="ic wide" aria-label="Side panel" aria-pressed={sideOpen} onClick={run('side')}><PanelLeft size={17} /></button></Tip>
        <Tip text={`${infoOpen ? 'Hide' : 'Show'} the history panel (${keysFor(KEYS.history)})`}><button type="button" className="ic wide" aria-label="History panel" aria-pressed={infoOpen} onClick={run('history')}><PanelRight size={17} /></button></Tip>
        <Menu trigger={<button type="button" className="ic" aria-label="More" title="More" disabled={!open}><Ellipsis size={18} /></button>}>
          {['undo', 'redo', 'create', 'add', 'find', 'close', 'compare', 'merge', 'snapshot', 'run', 'studio', 'one', 'zip', 'file', 'settings', 'projects'].map(item)}
          {view.aside > 0 && <MenuItem onSelect={() => void saveAside()}>Download what was set aside as damaged</MenuItem>}
        </Menu>
      </header>}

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
          <Notice tone="problem" actions={<button type="button" className="b small" onClick={() => void session.saveAsCopy(`${title} (copy)`).then((id) => go(`/app/${id}`), (e) => setToast({ text: `Could not keep it: ${e instanceof Error ? e.message : e}.` }))}>Keep it as a new project</button>}>
            This project was deleted in another tab. What you see here is no longer saved.
          </Notice>
        )}
      </div>

      {!studio && <nav className="acts" aria-label="Tools">
        <Tip text="Files"><button type="button" className="ic" aria-label="Files" aria-pressed={sideOpen && side === 'files'} onClick={() => choose('files')}><Files size={19} /></button></Tip>
        <Tip text={`Search in all files (${keysFor(KEYS.search)})`}><button type="button" className="ic" aria-label="Search" aria-pressed={sideOpen && side === 'search'} onClick={() => choose('search')}><Search size={19} /></button></Tip>
        <Tip text={`History (${keysFor(KEYS.history)})`}><button type="button" className="ic" aria-label="History" aria-pressed={infoOpen && tab === 'changes'} onClick={() => (infoOpen && tab === 'changes' ? showInfo(false) : openInfo('changes'))}><Past size={19} /></button></Tip>
        <Tip text="Snapshots"><button type="button" className="ic" aria-label="Snapshots" aria-pressed={infoOpen && tab === 'snapshots'} onClick={() => (infoOpen && tab === 'snapshots' ? showInfo(false) : openInfo('snapshots'))}><Diamond size={19} /></button></Tip>
        <Tip text="Ask about the history"><button type="button" className="ic" aria-label="Ask about the history" aria-pressed={infoOpen && tab === 'ask'} disabled={!open} onClick={() => (infoOpen && tab === 'ask' ? showInfo(false) : run('ask')())}><MessageCircleQuestionMark size={19} /></button></Tip>
        <Tip text={`Compare moments (${keysFor(KEYS.compare)})`}><button type="button" className="ic" aria-label="Compare" aria-pressed={mode === 'compare'} disabled={!open} onClick={run('compare')}><Diff size={19} /></button></Tip>
        <Tip text="Merge a branch"><button type="button" className="ic" aria-label="Merge a branch" aria-pressed={mode === 'merge'} disabled={!writable} onClick={() => (mode === 'merge' ? setMode('write') : merge())}><GitMerge size={19} /></button></Tip>
        <Tip text={`Studio (${keysFor(KEYS.studio)})`}><button type="button" className="ic" aria-label="Studio" disabled={!open} onClick={() => enterStudio()}><Clapperboard size={19} /></button></Tip>
        <Tip text="Settings"><button type="button" className="ic mt-auto" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Gear size={19} /></button></Tip>
      </nav>}
      {sideOpen && !studio && (
        <aside className="side" aria-label={shownSide === 'files' ? 'Files' : 'Search'} style={{ width: settings.side }}>
          {!open ? <p role="status" className="p-4 text-soft">Opening</p> : shownSide === 'files' ? (
            <Explorer
              files={files} absent={absent} badges={badges} active={active} writable={editable} naming={naming} onNaming={setNaming} onOpen={openedNow}
              onCreate={createNow} onRename={renameNow} onRemove={removeNow} onAdd={addNow}
            />
          ) : <FileSearch project={project} revision={revision} initial={asked} onHit={showHit} onGo={(file, from, to) => { workspace.live(); workspace.goTo(file, from, to); setMode('write'); setPhoneView('code') }} />}
          <Grip label="Width of the side panel" value={settings.side} limits={LIMITS.side} step={16} onChange={(v) => changeSettings({ side: v })} read={(x) => x - 48} />
        </aside>
      )}
      <main className={`mid ${viewing ? 'past' : ''}`}>
      {mode === 'compare' && open && <Compare project={project} revision={history} head={head} ends={ends} onEnds={setEnds} writable={writable} onClose={() => setMode('write')} onRestore={(entry, file) => { restore(entry, [file]); setEnds((e) => ({ ...e, b: project.head.id })) }} />}
      {mode === 'merge' && open && <Merge project={project} plan={plan} branches={branches} onBranch={setTheirs} choices={made} onChoices={(c) => setChoices({ at: `${head} ${source}`, made: c })} onMerge={carryOut} onClose={() => setMode('write')} />}
      {studio && studio !== 'replay' && open && (
        <Suspense fallback={<p className="blank" role="status">Opening</p>}>
          <Views
            view={studio} project={project} steps={steps} shown={shown} head={head} tip={tip} file={explored} writable={writable} onLook={browse} onBranch={branch} onCompare={compare}
            onName={(entry) => ask({ what: 'snapshot', entry })} onFile={explore} onDna={(file) => { explore(file); toStudio('dna') }}
          />
        </Suspense>
      )}
      <div className={mode === 'write' && (!studio || studio === 'replay') ? 'contents' : 'hidden'}>
      <Panes
        banner={mode === 'write' && <><LayerBar workspace={workspace} project={project} onLook={lookNow} />{viewing && (
            <div className="when" role="group" aria-label="The past">
              <strong>Viewing {moment(project.version(viewing.entry).updatedAt)}</strong><i>{project.version(viewing.entry).label ?? describe(project, steps.of(viewing.entry))}</i>
              <button type="button" className="b small main" disabled={!writable} onClick={() => restore(viewing.entry)}>Restore</button>
              <button type="button" className="b small" onClick={() => compare()}>Compare</button>
              <button type="button" className="b small" disabled={!writable} onClick={() => branch(viewing.entry)}>Branch from here</button>
              <button type="button" className="b small" onClick={() => goLive()}>Back to live</button>
            </div>
          )}</>}
        workspace={workspace} project={project} share={settings.share}
        empty={open && <>
          <p>{files.length === 0 ? 'This project has no files.' : 'No file is open.'}</p>
          <dl>
            {[['Files and commands', KEYS.finder], ['New file', KEYS.create], ['Search in all files', KEYS.search]].map(([t, k]) => <div key={t as string} className="contents"><dt>{t as string}</dt><dd><kbd>{keysFor(k as Keys)}</kbd></dd></div>)}
          </dl>
        </>}
        actions={<><LayerMenu layer={layer} disabled={active === null} onLayer={layered} />{!studio && <Tip text={`${split ? 'Close the second editor' : 'Split the editor'} (${keysFor(KEYS.split)})`}><button type="button" className="ic wide m-0.5" aria-label={split ? 'Close the second editor' : 'Split the editor'} disabled={active === null} onClick={run('split')}>{split ? <Square size={15} /> : <Columns2 size={16} />}</button></Tip>}</>}
      />
      </div>
      {outOpen && open && !studio && (
        <OutputPanel
          project={project} steps={steps} output={runner.output} search={runner.search} running={runner.running} shown={shown} head={head} file={main} writable={writable}
          onFile={chooseMain} onRun={() => runNow()} onStop={runner.stop} onFind={() => { const o = runner.output!; void runner.find(steps, o.entry, o.file) }}
          onPlace={goToLine} onLook={lookNow} onRestore={(entry) => restore(entry)} onClose={() => { runner.stop(); setOutOpen(false); workspace.focus() }}
          onCompare={(a, b) => { stopPlaying(); workspace.live(); setEnds({ a, b, active: 'a' }); setMode('compare') }}
        />
      )}
      </main>
      {studio === 'replay' && wide && open && <aside className="info moments" aria-label="Moments"><Moments project={project} steps={steps} tip={tip} shown={shown} onLook={browse} /></aside>}
      {infoOpen && open && !studio && (
        <aside className="info" aria-label="History" style={{ width: settings.info }}>
          <Grip left label="Width of the history panel" value={settings.info} limits={LIMITS.info} step={-16} onChange={(v) => changeSettings({ info: v })} read={(x) => innerWidth - x} />
          <HistoryPanel
            project={project} steps={steps} shown={shown} head={head} writable={writable} tab={tab} onTab={setTab}
            file={active} onLook={lookNow}
            onSnapshot={(entry) => ask({ what: 'snapshot', entry })} onUnname={(entry) => { project.unbookmark(entry); session.changed() }}
            onRenameLine={(line) => ask({ what: 'line', line })} onWork={branch} onMerge={merge} onCompare={compare}
          />
        </aside>
      )}
      {open && (settings.timeOpen || !wide || studio) && (
        <Timeline
          project={project} steps={steps} shown={at} head={head} onLook={move} onLive={() => (mode === 'compare' ? move(head) : goLive(false))}
          file={active === null ? null : { file: active, name: pathOf(project, active, shown).split('/').at(-1)! }} only={only} onOnly={setOnly}
          playing={player.playing} onPlay={player.play} speed={player.speed} onSpeed={player.faster}
          runs={ran}
          tags={mode === 'compare' ? [{ entry: ends.a, text: 'A' }, { entry: ends.b, text: 'B' }] : undefined}
          actions={<Tip text={`${viewing ? 'Name this moment' : 'Take a snapshot'} (${keysFor(KEYS.snapshot)})`}><button type="button" className="ic" aria-label="Take a snapshot" disabled={!writable} onClick={run('snapshot')}><Diamond size={15} /></button></Tip>}
        />
      )}

      <footer className="stat">
        <b className={viewing ? 'then' : ''}>{open && project.lineName(project.lineOf(shown))}</b>
        <span role="status" data-testid="save">{open ? STATUS[save] : 'Opening'}</span>
        {open && <span>{plural(project.size - 1, 'step')}</span>}
        {active !== null && open && <><CaretPlace workspace={workspace} />{project.form(active).crlf && <span title="Lines end with CR and LF when this file is downloaded">CRLF</span>}<span>{languageOf(pathOf(project, active, shown)).name}</span></>}
      </footer>
      {!studio && <nav className="dock" aria-label="Views">
        {([['files', 'Files', Files], ['code', 'Code', Code2], ['time', 'History', Past], ['search', 'Search', Search]] as const).map(([k, text, Icon]) => (
          <button key={k} type="button" aria-pressed={phoneView === k} onClick={() => { setPhoneView(k); if (k === 'search') askSearch({ text: '' }) }}><Icon size={20} />{text}</button>
        ))}
      </nav>}

      {toast && (
        <div role="status" className="toast pop">
          <span className="min-w-0">{toast.text}</span>
          {toast.undo && (toast.undo.after === head || toast.undo.otherwise) && <button type="button" className="b small" onClick={() => { const { after, otherwise } = toast.undo!; setToast(null); if (after === head) { workspace.live(); workspace.undo() } else otherwise!() }}>Undo</button>}
          <button type="button" className="b small" onClick={() => setToast(null)}>Dismiss</button>
        </div>
      )}
      <input ref={adding} type="file" multiple hidden aria-label="Add files" onChange={(e) => { const picked = [...e.target.files ?? []]; e.target.value = ''; void add(picked) }} />
      <Finder open={finder} files={files} commands={commands} onFile={opened} onClose={() => setFinder(false)} onCloseAutoFocus={(e) => { e.preventDefault(); workspace.focus() }} />
      {asking?.what === 'snapshot' && (
        <NameDialog
          title={asking.entry === head ? 'Take a snapshot' : `Name the moment of ${moment(project.version(asking.entry).updatedAt)}`} label="Name of the snapshot" value={project.version(asking.entry).label ?? ''}
          note={project.version(asking.entry).label ? 'Leave it empty to remove the name.' : 'So that you find this moment again. Everything else is kept too.'} onClose={() => ask(null)}
          onSave={(text) => {
            if (text) project.bookmark(asking.entry, text)
            else if (project.version(asking.entry).label) project.unbookmark(asking.entry)
            session.changed()
          }}
        />
      )}
      {asking?.what === 'line' && <NameDialog title="Rename this branch" label="Name of the branch" value={project.lineName(asking.line)} note="Leave it empty to go back to the standard name." onClose={() => ask(null)} onSave={(text) => { project.nameLine(asking.line, text); session.changed() }} />}
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}

const NO_CHOICES: Choices = new Map()

/** The newest value, but changing no more often than this. */
function useThrottled<T>(value: T, ms: number): T {
  const [kept, keep] = useState(value)
  const last = useRef(0)
  const newest = useRef(value)
  newest.current = value
  useEffect(() => {
    if (Object.is(kept, value)) return
    const t = setTimeout(() => {
      last.current = performance.now()
      keep(() => newest.current)
    }, Math.max(0, last.current + ms - performance.now()))
    return () => clearTimeout(t)
  }, [value, kept, ms])
  return kept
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
      <div className="mt-3 flex flex-wrap gap-2"><Link href="/app" className="b main">See your projects</Link>{actions}</div>
    </main>
  )
}
