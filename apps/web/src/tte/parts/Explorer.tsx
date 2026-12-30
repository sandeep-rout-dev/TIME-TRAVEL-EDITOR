import { tidyPath } from '@rootline/core'
import { ChevronDown, ChevronRight, Ellipsis, FileCode, FilePlus, FileUp } from 'lucide-react'
import { type KeyboardEvent, memo, useEffect, useMemo, useRef, useState } from 'react'
import { Menu, MenuItem } from '../../ui/index.tsx'
import { type Row, rows } from '../files/tree.ts'

/** A name being typed: for a new file, or for one that exists. */
export type Naming = { what: 'new'; value: string } | { what: 'rename'; row: Row }

/** Drawn again only when names, the open file or a name being typed change. Its callbacks must be stable. */
export const Explorer = memo(function Explorer({ files, absent, badges, active, writable, naming, onNaming, onOpen, onCreate, onRename, onRemove, onAdd }: {
  files: readonly { file: number; path: string }[]
  /** Files that do not exist at the moment shown, but do now. */
  absent: readonly { file: number; path: string }[]
  /** What the moment shown did to a file. */
  badges: ReadonlyMap<number, string> | null
  active: number | null; writable: boolean
  naming: Naming | null; onNaming(n: Naming | null): void
  onOpen(file: number): void
  /** These throw when a path cannot be used. */
  onCreate(path: string): void
  onRename(row: Row, path: string): void
  onRemove(files: number[], name: string): void
  onAdd(): void
}) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [at, setAt] = useState<string | null>(null)
  const tree = useRef<HTMLDivElement>(null)
  const list = useMemo(() => rows(files, closed), [files, closed])
  const activePath = files.find((f) => f.file === active)?.path
  // One row at a time can be reached with Tab: the one last used, or the open file.
  const current = list.find((r) => r.path === at) ?? list.find((r) => r.path === activePath) ?? list[0]

  const toggle = (path: string, open: boolean) => setClosed((c) => {
    const next = new Set(c)
    if (open) next.delete(path)
    else next.add(path)
    return next
  })
  const go = (row: Row | undefined) => {
    if (!row) return
    setAt(row.path)
    tree.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(row.path)}"]`)?.focus()
  }
  /** Where the focus belongs once the list has changed: a row, or a place in the list. */
  const next = useRef<{ file?: number; path?: string; place?: number } | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const want = next.current
    if (!want) return
    next.current = null
    const row = list.find((r) => (want.file !== undefined ? r.kind === 'file' && r.file === want.file : want.path !== undefined ? r.path === want.path : false)) ?? list[Math.min(want.place ?? 0, list.length - 1)]
    if (row) go(row)
    else add.current?.focus()
  }, [files])
  const remove = (row: Row) => {
    next.current = { place: list.indexOf(row) }
    onRemove(row.kind === 'file' ? [row.file] : files.filter((f) => f.path.startsWith(`${row.path}/`)).map((f) => f.file), row.path)
  }

  const onKey = (e: KeyboardEvent, row: Row) => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return
    const i = list.indexOf(row)
    const act: Record<string, () => void> = {
      ArrowDown: () => go(list[i + 1]),
      ArrowUp: () => go(list[i - 1]),
      Home: () => go(list[0]),
      End: () => go(list.at(-1)),
      ArrowRight: () => { if (row.kind === 'folder') { if (row.open) go(list[i + 1]); else toggle(row.path, true) } },
      ArrowLeft: () => {
        if (row.kind === 'folder' && row.open) toggle(row.path, false)
        else go(list.slice(0, i).findLast((r) => r.depth < row.depth))
      },
      Enter: () => press(row),
      ' ': () => press(row),
      F2: () => { if (writable) onNaming({ what: 'rename', row }) },
      Delete: () => { if (writable) remove(row) },
    }
    const run = act[e.key]
    if (!run) return
    e.preventDefault()
    run()
  }
  const press = (row: Row) => {
    setAt(row.path)
    if (row.kind === 'folder') toggle(row.path, !row.open)
    else onOpen(row.file)
  }

  return (
    <>
      <div className="cap">
        <h2 className="mr-auto">Files</h2>
        <button ref={add} type="button" className="ic" aria-label="New file" title="New file" disabled={!writable} onClick={() => onNaming({ what: 'new', value: '' })}><FilePlus size={16} /></button>
        <button type="button" className="ic" aria-label="Add files from this device" title="Add files from this device" disabled={!writable} onClick={onAdd}><FileUp size={16} /></button>
      </div>
      <div className="scroll">
        {naming?.what === 'new' && <NameField label="Path of the new file" value={naming.value} onDone={() => onNaming(null)} onSave={onCreate} />}
        {list.length === 0 && !naming && (
          <div className="grid gap-3 px-2 py-3 text-soft">
            <p>No files yet.</p>
            <button type="button" className="b small" disabled={!writable} onClick={() => onNaming({ what: 'new', value: '' })}>Create a file</button>
          </div>
        )}
        <div role="tree" aria-label="Files" ref={tree}>
          {list.map((row) => (naming?.what === 'rename' && naming.row.path === row.path ? (
            <NameField key={row.path} label={`New path of ${row.path}`} value={row.path} select={row.name} onDone={() => { onNaming(null); setTimeout(() => go(row), 0) }} onSave={(path) => { onRename(row, path); next.current = { ...(row.kind === 'file' ? { file: row.file } : { path: tidyPath(path) }), place: list.indexOf(row) } }} />
          ) : (
            <div
              key={row.path} role="treeitem" className="row" data-path={row.path} tabIndex={row === current ? 0 : -1}
              aria-level={row.depth + 1} aria-posinset={row.place} aria-setsize={row.of} aria-selected={row.kind === 'file' && row.file === active}
              {...(row.kind === 'folder' && { 'aria-expanded': row.open })}
              aria-label={row.kind === 'file' && badges?.has(row.file) ? `${row.name}, ${badges.get(row.file)}` : row.name} onKeyDown={(e) => onKey(e, row)} onClick={() => press(row)}
            >
              <span className="name" style={{ paddingLeft: 8 + row.depth * 14 }}>
                {row.kind === 'folder' ? (row.open ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <FileCode size={14} className="flex-none" />}
                <span>{row.name}</span>
              </span>
              {' '}
              {row.kind === 'file' && badges?.has(row.file) && <em>{badges.get(row.file)}</em>}
              {writable && (
                <span onClick={(e) => e.stopPropagation()}>
                  <Menu trigger={<button type="button" className="ic" tabIndex={-1} aria-label={`Options for ${row.name}`}><Ellipsis size={15} /></button>}>
                    {row.kind === 'folder' && <MenuItem onSelect={() => onNaming({ what: 'new', value: `${row.path}/` })}>New file here</MenuItem>}
                    <MenuItem onSelect={() => onNaming({ what: 'rename', row })}>Rename or move</MenuItem>
                    <MenuItem className="text-danger" onSelect={() => remove(row)}>Delete</MenuItem>
                  </Menu>
                </span>
              )}
            </div>
          )))}
        </div>
        {absent.length > 0 && (
          <div className="mt-3">
            <p className="px-2 pb-1 text-[12px] text-soft">Not there at this moment</p>
            {absent.map((f) => <p key={f.file} className="row gone" title={f.path}><span className="name pl-2"><FileCode size={14} className="flex-none" /><span>{f.path}</span></span></p>)}
          </div>
        )}
      </div>
    </>
  )
})

/** A path typed in place. Problems are said below it, and nothing is lost. */
function NameField({ label, value, select, onSave, onDone }: { label: string; value: string; select?: string; onSave(path: string): void; onDone(): void }) {
  const [text, setText] = useState(value)
  const [problem, setProblem] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const settled = useRef(false)
  useEffect(() => {
    const take = () => {
      const el = input.current
      if (!el || document.activeElement === el) return
      el.focus()
      const from = select ? value.length - select.length : value.length
      const dot = value.lastIndexOf('.')
      el.setSelectionRange(from, select && dot > from ? dot : value.length)
    }
    take() // at once, so that nothing typed after a shortcut ends up in the code
    // A menu that led here gives the focus back to its button while it closes.
    const t = setTimeout(() => { take(); settled.current = true }, 40)
    return () => clearTimeout(t)
  }, [])
  const save = () => {
    if (!text.trim()) return onDone()
    try {
      onSave(text)
      onDone()
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
      input.current?.focus()
    }
  }
  return (
    <div className="py-1">
      <input
        ref={input} className="field font-mono text-[12px]" aria-label={label} placeholder="src/name.js" value={text} spellCheck={false} autoCapitalize="off"
        aria-invalid={problem !== ''} aria-describedby="name-problem"
        onChange={(e) => { setText(e.target.value); setProblem('') }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) save()
          if (e.key === 'Escape') { e.preventDefault(); onDone() }
        }}
        onBlur={() => { if (settled.current && !problem && (text.trim() === '' || text === value)) onDone() }}
      />
      <p id="name-problem" role="alert" className="px-1 pt-1 text-[12px] text-danger empty:hidden">{problem && `${problem[0]!.toUpperCase()}${problem.slice(1)}.`}</p>
    </div>
  )
}
