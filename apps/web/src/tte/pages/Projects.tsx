import type { ProjectMeta } from '@rootline/core'
import { Ellipsis, FolderUp, Plus, Settings as Gear, Upload } from 'lucide-react'
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { download, plural } from '../../engine/app.ts'
import { onDocumentsChanged, useUnsaved } from '../../engine/registry.ts'
import { Dialog, Input, Menu, MenuItem, Notice } from '../../ui/index.tsx'
import { projects } from '../engine/client.ts'
import { storeProject } from '../engine/session.ts'
import { chosen } from '../files/intake.ts'
import { moment } from '../format.ts'
import { Mark } from '../parts/Logo.tsx'
import { SettingsDialog } from '../parts/SettingsDialog.tsx'
import { buildSample, SAMPLE_TITLE } from '../sample.ts'

const SEEN = 'tte:sample'
const WARNED = 'tte:storage-note'
const remember = (key: string) => { try { localStorage.setItem(key, '1') } catch { /* asked again next time */ } }
const recall = (key: string) => { try { return localStorage.getItem(key) !== null } catch { return false } }

/** A new visitor gets one sample. Deleting it does not bring it back. */
let welcoming: Promise<unknown> | undefined
async function listProjects(): Promise<ProjectMeta[]> {
  const list = await projects().list()
  if (list.length > 0 || recall(SEEN)) return list
  welcoming ??= storeProject(projects(), SAMPLE_TITLE, buildSample()).then(() => remember(SEEN))
  await welcoming
  return projects().list()
}

const WITH_HISTORY = /\.(tte|rootline)$/i
const some = (names: string[]) => (names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', '))

type Asking = { what: 'rename' | 'delete'; project: ProjectMeta } | null

export function Projects() {
  const [list, setList] = useState<ProjectMeta[] | null>(null)
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const [asking, ask] = useState<Asking>(null)
  const [settings, setSettings] = useState(false)
  const [atRisk, setAtRisk] = useState(false)
  const [over, setOver] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const [, go] = useLocation()
  const unsaved = useUnsaved()

  const refresh = useCallback(async () => {
    try {
      setList(await listProjects())
      setProblem('')
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    document.title = 'Projects · TTE'
    void refresh()
    const again = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', again)
    const stop = onDocumentsChanged(() => void refresh())
    void navigator.storage?.persist?.().then((kept) => setAtRisk(!kept && !recall(WARNED)))
    return () => {
      document.removeEventListener('visibilitychange', again)
      stop()
    }
  }, [refresh])

  /** Runs an action and says so if it fails. */
  const attempt = async (what: string, act: () => Promise<unknown>) => {
    setNote(null)
    try {
      await act()
    } catch (e) {
      setNote({ bad: true, text: `${what}: ${e instanceof Error ? e.message : e}.` })
    }
    await refresh()
  }
  const create = () => attempt('Could not create a project', async () => go(`/next/${await projects().create('Untitled project', [['main.js', '']])}`))

  const take = (picked: File[]) => {
    const [one] = picked
    if (!one) return
    if (picked.length === 1 && WITH_HISTORY.test(one.name)) {
      return attempt(`Could not import “${one.name}”`, async () => {
        const { id, damaged } = await projects().importFile(one.name, new Uint8Array(await one.arrayBuffer()))
        if (!damaged) return go(`/next/${id}`)
        setNote({ bad: true, text: `“${one.name}” was imported, but some of its history is damaged and could not be read.` })
      })
    }
    return attempt('Could not import the files', async () => {
      const { title, take, left } = chosen(picked.map((f) => ({ path: f.webkitRelativePath || f.name, size: f.size, from: f })))
      const plain = await Promise.all(take.map(async (f) => ({ path: f.path, bytes: new Uint8Array(await f.from.arrayBuffer()) })))
      const { id, skipped } = plain.length > 0 ? await projects().importFiles(title, plain) : { id: null, skipped: [] }
      const out = [...left, ...skipped]
      if (id && out.length === 0) return go(`/next/${id}`)
      setNote({ bad: !id, text: `${id ? `“${title}” was imported.` : 'Nothing was imported.'} Left out, because ${out.length === 1 ? 'it is' : 'they are'} not text, too large or not part of the source: ${some(out)}.` })
    })
  }
  const picker = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = [...e.target.files ?? []]
    e.target.value = ''
    void take(picked)
  }
  const drag = {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      // A dropped folder arrives as something that cannot be read as a file.
      const folders = [...e.dataTransfer.items].some((i) => i.webkitGetAsEntry?.()?.isDirectory)
      if (folders) setNote({ bad: true, text: 'To bring in a folder, use “Open a folder”.' })
      else void take([...e.dataTransfer.files])
    },
  }

  return (
    <div className={`home ${over ? 'over' : ''}`} {...drag}>
      <div>
        <header>
          <span className="logo mr-auto"><Mark size={24} />TTE</span>
          <button type="button" className="ic" aria-label="Settings" title="Settings" onClick={() => setSettings(true)}><Gear size={18} /></button>
        </header>
        <main>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <h1>Projects</h1>
            <button type="button" className="b" disabled={!list} onClick={() => files.current!.click()}><Upload size={16} />Import files</button>
            <button type="button" className="b max-sm:hidden" disabled={!list} onClick={() => folder.current!.click()}><FolderUp size={16} />Open a folder</button>
            <button type="button" className="b main" disabled={!list} onClick={create}><Plus size={16} />New project</button>
            <input ref={files} type="file" multiple hidden aria-label="Import files" onChange={picker} />
            <input ref={folder} type="file" hidden aria-label="Open a folder" onChange={picker} {...{ webkitdirectory: '' }} />
          </div>

          <div className="mt-6 grid gap-3 empty:hidden [&>[role]]:rounded-panel [&>[role]]:border">
            {unsaved.map((u) => (
              <Notice
                key={u.id} tone="problem"
                actions={u.save === 'deleted' ? <>
                  <button type="button" className="b small" onClick={() => void attempt('Could not keep it', () => u.session.saveAsCopy(`${u.title} (copy)`))}>Keep it as a new project</button>
                  <button type="button" className="b small" onClick={() => u.session.discard()}>Discard</button>
                </> : <Link href={`/next/${u.id}`} className="b small">Open it</Link>}
              >
                {u.save === 'deleted'
                  ? <>“{u.title}” was deleted in another tab, but has work that isn’t saved anywhere else.</>
                  : <>“{u.title}” has work that could not be saved ({u.problem}). TTE will keep trying while this tab is open.</>}
              </Notice>
            ))}
            {note && <Notice tone={note.bad ? 'problem' : 'info'} actions={<button type="button" className="b small" onClick={() => setNote(null)}>Dismiss</button>}>{note.text}</Notice>}
            {atRisk && list && (
              <Notice actions={<button type="button" className="b small" onClick={() => { remember(WARNED); setAtRisk(false) }}>Got it</button>}>
                Your browser may clear projects if this device runs low on space. Download a copy of anything important.
              </Notice>
            )}
          </div>

          {problem ? (
            <div role="alert" className="list p-6">
              <h2 className="text-lg font-semibold">TTE can’t reach its storage</h2>
              <p className="mt-1 text-soft">Projects are kept in this browser, which may be blocking storage for this site. ({problem})</p>
              <button type="button" className="b mt-4" onClick={() => location.reload()}>Try again</button>
            </div>
          ) : !list ? (
            <p role="status" className="mt-6 text-soft">Loading your projects</p>
          ) : list.length === 0 ? (
            <div className="list p-8">
              <h2 className="text-lg font-semibold">Nothing here yet</h2>
              <p className="mt-1 max-w-[56ch] text-soft">Start a project, or bring in files you already have. Every change is kept on this device.</p>
              <button type="button" className="b main mt-5" onClick={create}><Plus size={16} />New project</button>
            </div>
          ) : (
            <ul className="list">
              {list.map((p) => (
                <li key={p.id}>
                  <Link href={`/next/${p.id}`}>{p.title}</Link>
                  <p className="paths">{p.paths.length === 0 ? 'No files' : p.paths.join('  ')}{p.files > p.paths.length && `  and ${p.files - p.paths.length} more`}</p>
                  <p className="facts">{moment(p.updatedAt)}<br /> {plural(p.entries - 1, 'change')}</p>
                  <div className="more">
                    <Menu trigger={<button type="button" className="ic" aria-label={`Options for ${p.title}`}><Ellipsis size={18} /></button>}>
                      <MenuItem onSelect={() => ask({ what: 'rename', project: p })}>Rename</MenuItem>
                      <MenuItem onSelect={() => void attempt('Could not download it', async () => {
                        const { file, damaged } = await projects().exportFile(p.id)
                        download(`${p.title}.tte`, file)
                        if (damaged) setNote({ bad: true, text: `Some of the history of “${p.title}” is damaged and is missing from the download. Open the project to download what was set aside.` })
                      })}>Download with its history</MenuItem>
                      <MenuItem className="text-danger" onSelect={() => ask({ what: 'delete', project: p })}>Delete</MenuItem>
                    </Menu>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </main>
      </div>

      <SettingsDialog open={settings} onClose={() => setSettings(false)} />
      {asking?.what === 'rename' && (
        <Dialog open onClose={() => ask(null)} title="Rename project">
          <form className="mt-4" onSubmit={(e) => {
            e.preventDefault()
            const title = String(new FormData(e.currentTarget).get('title')).trim()
            ask(null)
            if (title) void attempt('Could not rename it', () => projects().rename(asking.project.id, title))
          }}>
            <Input name="title" aria-label="Name" defaultValue={asking.project.title} maxLength={120} autoFocus onFocus={(e) => e.target.select()} />
            <div className="mt-4 flex justify-end gap-2"><button type="button" className="b" onClick={() => ask(null)}>Cancel</button><button type="submit" className="b main">Rename</button></div>
          </form>
        </Dialog>
      )}
      <Dialog
        open={asking?.what === 'delete'} onClose={() => ask(null)} title={`Delete “${asking?.project.title}”?`}
        description="All of its files and their whole history will be removed from this device. This can’t be undone."
      >
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="b" onClick={() => ask(null)}>Cancel</button>
          <button type="button" className="b stop" onClick={() => {
            const { id } = asking!.project
            ask(null)
            void attempt('Could not delete it', () => projects().remove(id))
          }}>Delete</button>
        </div>
      </Dialog>
    </div>
  )
}
