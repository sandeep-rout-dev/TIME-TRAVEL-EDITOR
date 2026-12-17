import type { DocMeta } from '@rootline/core'
import { Ellipsis, Plus, Settings as Gear, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { download, plural, storage, storeNew } from '../engine/app.ts'
import { onDocumentsChanged, useUnsaved } from '../engine/open.ts'
import { buildSample, SAMPLE_TITLE } from '../features/sample.ts'
import { SettingsDialog } from '../features/Settings.tsx'
import { when } from '../map/LineMap.tsx'
import { Button, Dialog, Input, Menu, MenuItem, Notice } from '../ui/index.tsx'

const SEEN = 'rootline:sample'
const WARNED = 'rootline:storage-note'
const remember = (key: string) => { try { localStorage.setItem(key, '1') } catch { /* asked again next time */ } }
const recall = (key: string) => { try { return localStorage.getItem(key) !== null } catch { return false } }

/** A new visitor gets one sample. Deleting it does not bring it back. */
let welcoming: Promise<void> | undefined
async function listDocuments(): Promise<DocMeta[]> {
  const docs = await storage().list()
  if (docs.length > 0 || recall(SEEN)) return docs
  welcoming ??= storeNew(storage(), SAMPLE_TITLE, buildSample()).then(() => remember(SEEN))
  await welcoming
  return storage().list()
}

type Asking = { what: 'rename' | 'delete'; doc: DocMeta } | null

export function Documents() {
  const [docs, setDocs] = useState<DocMeta[] | null>(null)
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const [asking, ask] = useState<Asking>(null)
  const [settings, setSettings] = useState(false)
  const [atRisk, setAtRisk] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const [, go] = useLocation()
  const unsaved = useUnsaved()

  const refresh = useCallback(async () => {
    try {
      setDocs(await listDocuments())
      setProblem('')
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    document.title = 'Documents · Rootline'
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
  const attempt = async (what: string, act: () => Promise<void>) => {
    setNote(null)
    try {
      await act()
    } catch (e) {
      setNote({ bad: true, text: `${what}: ${e instanceof Error ? e.message : e}.` })
    }
    await refresh()
  }
  const create = () => attempt('Could not create a document', async () => go(`/app/${await storage().create('Untitled')}`))
  const importFile = (f: File) => attempt(`Could not import “${f.name}”`, async () => {
    const { id, dropped } = await storage().importFile(f.name, new Uint8Array(await f.arrayBuffer()))
    if (dropped === 0) return go(`/app/${id}`)
    setNote({ bad: true, text: `“${f.name}” was imported, but ${plural(dropped, 'damaged version')} in it could not be read.` })
  })

  return (
    <div className="h-full overflow-y-auto">
      <main className="mx-auto max-w-3xl px-5 py-10">
        <p className="font-semibold text-action"><a href="/" className="hover:underline">Rootline</a></p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-3xl font-semibold tracking-tight">Documents</h1>
          <Button kind="quiet" icon aria-label="Settings" title="Settings" onClick={() => setSettings(true)}><Gear size={17} /></Button>
          <Button onClick={() => file.current!.click()} disabled={!docs}><Upload size={16} />Import</Button>
          <Button kind="primary" onClick={create} disabled={!docs}><Plus size={16} />New document</Button>
          <input
            ref={file} type="file" hidden aria-label="Import a file" accept=".rootline,.json,.txt,.md,text/plain"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void importFile(f)
            }}
          />
        </div>

        <div className="mt-6 grid gap-3 [&>[role]]:rounded-panel [&>[role]]:border">
          {unsaved.map((u) => (
            <Notice
              key={u.id} tone="problem"
              actions={u.save === 'deleted' ? <>
                <Button onClick={() => void attempt('Could not keep it', async () => { await u.session.saveAsCopy(`${u.title} (copy)`) })}>Keep it as a new document</Button>
                <Button onClick={() => u.session.discard()}>Discard</Button>
              </> : <Link href={`/app/${u.id}`} className="inline-flex h-9 items-center rounded-control border border-control bg-sheet px-3 hover:bg-bg">Open it</Link>}
            >
              {u.save === 'deleted'
                ? <>“{u.title}” was deleted in another tab, but has writing that isn’t saved anywhere else.</>
                : <>“{u.title}” has writing that could not be saved ({u.problem}). Rootline will keep trying while this tab is open.</>}
            </Notice>
          ))}
          {note && <Notice tone={note.bad ? 'problem' : 'info'} actions={<Button onClick={() => setNote(null)}>Dismiss</Button>}>{note.text}</Notice>}
          {atRisk && docs && (
            <Notice actions={<Button onClick={() => { remember(WARNED); setAtRisk(false) }}>Got it</Button>}>
              Your browser may clear documents if this device runs low on space. Download a copy of anything important.
            </Notice>
          )}
        </div>

        {problem ? (
          <div role="alert" className="mt-6 rounded-panel border border-line bg-sheet p-6">
            <h2 className="text-lg font-semibold">Rootline can’t reach its storage</h2>
            <p className="mt-1 text-soft">Documents are kept in this browser, which may be blocking storage for this site. ({problem})</p>
            <Button className="mt-4" onClick={() => location.reload()}>Try again</Button>
          </div>
        ) : !docs ? (
          <p role="status" className="mt-6 text-soft">Loading your documents</p>
        ) : docs.length === 0 ? (
          <div className="mt-6 rounded-panel border border-line bg-sheet p-8">
            <h2 className="text-lg font-semibold">Nothing here yet</h2>
            <p className="mt-1 text-soft">Start a document and every version of it will be kept on this device.</p>
            <Button kind="primary" className="mt-4" onClick={create}><Plus size={16} />New document</Button>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-line rounded-panel border border-line bg-sheet">
            {docs.map((d) => (
              <li key={d.id} className="relative flex items-center gap-3 px-4 py-3 first:rounded-t-panel last:rounded-b-panel hover:bg-bg/60">
                <div className="min-w-0 flex-1">
                  <Link href={`/app/${d.id}`} className="block truncate font-semibold after:absolute after:inset-0">{d.title}</Link>
                  <p className="truncate text-soft">{d.preview.replace(/\s+/g, ' ').trim() || 'Empty'}</p>
                  <p className="text-sm text-soft">{when(d.updatedAt)}, {plural(d.versions, 'version')}</p>
                </div>
                <div className="relative">
                  <Menu trigger={<Button kind="quiet" icon aria-label={`Options for ${d.title}`}><Ellipsis size={18} /></Button>}>
                    <MenuItem onSelect={() => ask({ what: 'rename', doc: d })}>Rename</MenuItem>
                    <MenuItem onSelect={() => void attempt('Could not download it', async () => {
                      const { file: data, dropped } = await storage().exportFile(d.id)
                      download(`${d.title}.rootline`, data)
                      if (dropped > 0) setNote({ bad: true, text: `The download of “${d.title}” is missing ${plural(dropped, 'damaged version')} that could not be read. Open the document to download what was set aside.` })
                    })}>Download the whole history</MenuItem>
                    <MenuItem className="text-danger" onSelect={() => ask({ what: 'delete', doc: d })}>Delete</MenuItem>
                  </Menu>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>

      <SettingsDialog open={settings} onClose={() => setSettings(false)} />
      {asking?.what === 'rename' && (
        <Dialog open onClose={() => ask(null)} title="Rename document">
          <form className="mt-4" onSubmit={(e) => {
            e.preventDefault()
            const title = String(new FormData(e.currentTarget).get('title')).trim()
            ask(null)
            if (title) void attempt('Could not rename it', () => storage().rename(asking.doc.id, title))
          }}>
            <Input name="title" aria-label="Title" defaultValue={asking.doc.title} maxLength={120} autoFocus onFocus={(e) => e.target.select()} />
            <div className="mt-4 flex justify-end gap-2"><Button onClick={() => ask(null)}>Cancel</Button><Button type="submit" kind="primary">Rename</Button></div>
          </form>
        </Dialog>
      )}
      <Dialog
        open={asking?.what === 'delete'} onClose={() => ask(null)} title={`Delete “${asking?.doc.title}”?`}
        description={`The document and ${plural(asking?.doc.versions ?? 0, 'version')} will be removed from this device. This can’t be undone.`}
      >
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => ask(null)}>Cancel</Button>
          <Button kind="danger" onClick={() => {
            const { id } = asking!.doc
            ask(null)
            void attempt('Could not delete it', () => storage().remove(id))
          }}>Delete</Button>
        </div>
      </Dialog>
    </div>
  )
}
