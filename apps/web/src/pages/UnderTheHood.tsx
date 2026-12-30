/** Real figures for one stored document, and the trees of two of its versions. */
import { Census, type History, magnify, type Node, type Project, type ProjectMeta } from '@rootline/core'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Comparison, MEASURED } from '../charts/Comparison.tsx'
import { COLUMN, EDGE, STATUS, Tree } from '../hood/Tree.tsx'
import { fitLimit, shownTree } from '../hood/tree.ts'
import { firstFile } from '../tte/editor/workspace.ts'
import { projects } from '../tte/engine/client.ts'
import { readProject } from '../tte/engine/read.ts'
import { pathOf } from '../tte/parts/Panes.tsx'
import { buildSample } from '../tte/sample.ts'
import { cx } from '../ui/basic.tsx'
import { plural } from '../ui/files.ts'
import { Frame } from './Frame.tsx'

const SLICE = 4
/** Pieces of this size make a tree of a short text. The editor itself uses 256. */
const SMALL = 16
/** Rebuilding more than this in small pieces would take too long for one step. Every version counts, not only the newest. */
const MAGNIFY = { characters: 20_000, versions: 2000 }
/** With fewer nodes than this there is little to see as stored. */
const FEW = 12

export function UnderTheHood() {
  /** Null: the newest project, whichever that is. */
  const [id, setId] = useState(() => new URLSearchParams(location.search).get('project'))
  const [list, setList] = useState<ProjectMeta[] | null>(null)
  const [read, setRead] = useState<{ id: string | null; project: Project } | null>(null)
  const [file, setFile] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  const meta = list?.find((d) => (id === null ? true : d.id === id)) ?? null
  const missing = list !== null && id !== null && !meta
  const sample = list?.length === 0 && !missing

  useEffect(() => {
    document.title = 'Under the hood · TTE'
    projects().list().then(setList, (e) => setProblem(`Your projects could not be listed (${say(e)}).`))
  }, [])
  useEffect(() => {
    if (!list || missing) return
    let mine = true
    const show = (id: string | null, project: Project) => {
      if (!mine) return
      setRead({ id, project })
      setFile(firstFile(project))
    }
    setRead(null)
    setProblem('')
    if (!meta) show(null, buildSample())
    else readProject(projects(), meta.id).then(({ project }) => show(meta.id, project), (e) => { if (mine) setProblem(`This project could not be read (${say(e)}).`) })
    return () => { mine = false }
  }, [list, meta?.id, missing])
  const trouble = missing ? 'That project isn’t on this device. It may have been deleted, or made in another browser.' : problem

  return (
    <Frame>
      <main id="main" className="land !pt-8">
        <h1 className="text-[40px] leading-tight tracking-tight">Under the hood</h1>
        <p className="sub">Every version of a file is a tree of small nodes. Versions share the nodes they have in common, which is why keeping all of them takes so little space. These are the real nodes {sample ? 'of the sample project' : 'of your own files'}.</p>
        {(read || missing || problem) && (
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-[15px]">
            {list && list.length > 0 && (
              <label className="flex items-center gap-3">Project
                <select value={missing ? '' : meta?.id ?? ''} className="field max-w-64" onChange={(e) => { setId(e.target.value); window.history.replaceState(null, '', `?project=${e.target.value}`) }}>
                  {missing && <option value="" disabled>Choose one</option>}
                  {list.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                </select>
              </label>
            )}
            {read && file !== null && (
              <label className="flex items-center gap-3">File
                <select value={file} className="field max-w-80" onChange={(e) => setFile(Number(e.target.value))}>
                  {Array.from({ length: read.project.fileCount }, (_, f) => <option key={f} value={f}>{pathOf(read.project, f)}</option>)}
                </select>
              </label>
            )}
          </div>
        )}
        {trouble ? <p role="alert" className="mt-8 rounded-panel border border-line bg-del p-5">{trouble}</p>
          : !read ? <p role="status" className="mt-8 text-soft">Reading the project</p>
            : file === null ? <p className="mt-8 text-soft">This project has no files.</p>
              : <Inside key={`${read.id} ${file}`} h={read.project.history(file)} id={read.id} />}
        {MEASURED.cells.length > 0 && (
          <section aria-labelledby="beside" className="mt-16 max-w-3xl">
            <h2 id="beside" className="text-2xl tracking-tight">Beside simpler methods</h2>
            <p className="mt-3 text-soft">Measured on this project’s own laptop, not on your files. <a href="/docs/benchmarks#comparison">How it was measured, and all results</a></p>
            <Comparison measures={['memory', 'open']} />
          </section>
        )}
      </main>
    </Frame>
  )
}

const say = (e: unknown) => (e instanceof Error ? e.message : String(e))

const size = (bytes: number) => (bytes < 1000 ? `${bytes} bytes` : bytes < 999_500 ? `${(bytes / 1000).toFixed(1)} KB` : `${(bytes / 1e6).toFixed(1)} MB`)

function Inside({ h, id }: { h: History; id: string | null }) {
  const census = useMemo(() => new Census(h), [h])
  const [done, setDone] = useState(false)
  const [, count] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const work = () => {
      const finished = census.advance(performance.now() + SLICE)
      count((n) => n + 1)
      if (finished) setDone(true)
      else timer = setTimeout(work, 0)
    }
    work()
    return () => clearTimeout(timer)
  }, [census])
  const [file, setFile] = useState<string | null>(null)
  const measure = async () => {
    setFile('Measuring')
    try {
      setFile(size((await projects().exportFile(id!)).file.length))
    } catch (e) {
      setFile(`Could not be measured: ${e instanceof Error ? e.message : e}`)
    }
  }
  const n = (x: number) => x.toLocaleString('en')

  return (
    <>
      <dl aria-busy={!done} data-testid="figures" className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 border-t-2 border-(--track) pt-5 md:grid-cols-4">
        <Figure name="Versions" value={n(h.size)} />
        <Figure name="Nodes stored" value={n(census.nodes)} note={`${n(census.references)} if nothing were shared (calculated)`} />
        <Figure name="Characters stored" value={n(census.characters)} note={`${n(census.copies)} in full copies (calculated)`} />
        <Figure name="Project as a file" value={file ?? (id ? <button type="button" className="b small font-sans" onClick={() => void measure()}>Measure</button> : 'Not stored')} note="compressed, with all files and their history" />
      </dl>
      <Trees h={h} />
    </>
  )
}

const Figure = ({ name, value, note }: { name: string; value: ReactNode; note?: string }) => (
  <div>
    <dt className="text-soft">{name}</dt>
    <dd className="mt-0.5 font-mono text-2xl">{value}</dd>
    {note && <dd className="text-sm text-soft">{note}</dd>}
  </div>
)

function Trees({ h }: { h: History }) {
  const canMagnify = useMemo(() => h.size <= MAGNIFY.versions && Array.from({ length: h.size }, (_, v) => v).every((v) => h.version(v).rope.length <= MAGNIFY.characters), [h])
  const [small, setSmall] = useState(() => canMagnify && nodesIn(h.head.rope.root) < FEW)
  const shown = useMemo(() => (small ? magnify(h, SMALL) : h), [h, small])
  const [b, setB] = useState(h.head.id)
  /** Null: the version before B, whichever B is. */
  const [pinned, pin] = useState<number | null>(null)
  const a = pinned ?? h.parent(b) ?? b
  const [opened, setOpened] = useState<ReadonlySet<Node>>(new Set())
  const [chosen, choose] = useState<Node | null>(null)
  const [ra, rb] = [shown.version(a).rope, shown.version(b).rope]
  const box = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(13)
  useLayoutEffect(() => {
    const o = new ResizeObserver(() => setColumns(Math.floor((box.current!.clientWidth - 16 - 2 * EDGE) / COLUMN) + 1))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const limit = useMemo(() => fitLimit(ra, rb, columns), [ra, rb, columns])
  const tree = useMemo(() => shownTree(ra, rb, { limit, opened }), [ra, rb, limit, opened])
  // On a narrow screen the picture scrolls. Start where the news is: at the top of version B.
  useLayoutEffect(() => {
    const el = box.current!
    const top = tree.nodes.find((x) => x.node === rb.root)
    if (top) el.scrollLeft = EDGE + top.column * COLUMN - el.clientWidth / 2
  }, [ra, rb, limit])
  const names = useMemo(() => {
    const m = new Map<Node, string>()
    if (ra.root) m.set(ra.root, `Version ${a}`)
    if (rb.root) m.set(rb.root, ra.root === rb.root && a !== b ? `Versions ${a} and ${b}` : `Version ${b}`)
    return m
  }, [ra, rb, a, b])

  const picked = tree.nodes.find((x) => x.node === chosen)
  const total = tree.shared + tree.fresh

  return (
    <section aria-labelledby="trees" className="mt-14">
      <h2 id="trees" className="text-2xl font-bold tracking-tight">Two versions, one set of nodes</h2>
      <div className="mt-5 grid max-w-3xl gap-4 text-[15px]">
        <Pick name="A" value={a} most={h.size - 1} note={pinned === null && a !== b ? 'the one before' : ''} onChange={pin} />
        <Pick name="B" value={b} most={h.size - 1} note={b === h.size - 1 ? 'the newest' : ''} onChange={setB} />
        <div className="flex flex-wrap gap-2">
          {pinned !== null && <button type="button" className="b small" onClick={() => pin(null)}>Follow the one before</button>}
          {canMagnify && <button type="button" className="b small" aria-pressed={small} onClick={() => setSmall(!small)}>{small ? 'Show it as stored' : 'Magnify it'}</button>}
        </div>
      </div>
      <p className="mt-3 max-w-[75ch] text-soft" data-testid="view">
        {small
          ? `Magnified: the same versions rebuilt in pieces of up to ${SMALL} characters, so there is a tree to look at. The stored file uses pieces of up to ${h.maxLeaf}.`
          : `As stored: the file’s real nodes, in pieces of up to ${h.maxLeaf} characters.${canMagnify ? '' : ' This file, or an earlier version of it, is too long to magnify.'}`}
      </p>
      <div ref={box} tabIndex={0} role="region" aria-label="Picture of the nodes" className="mt-4 overflow-x-auto rounded-t-panel border border-b-0 border-line bg-(--bg2) px-2 py-4">
        {tree.nodes.length > 0
          ? <Tree tree={tree} names={names} chosen={picked ? chosen : null} onChoose={choose} onOpen={(x) => setOpened(new Set([...opened, x]))} />
          : <p className="p-8 text-center text-soft">Both versions are empty, so there are no nodes.</p>}
      </div>
      <div className="rounded-b-panel border border-line bg-(--bg2) px-4 py-3">
        <p data-testid="sharing" className="font-semibold">
          {total === 0 ? `Version ${b} is empty.` : `Version ${b} shares ${n(tree.shared)} of its ${plural(total, 'node')} with version ${a}. ${n(tree.fresh)} ${tree.fresh === 1 ? 'is' : 'are'} new.`}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-soft">
          <Key className="border-2 border-ink">In both, stored once</Key>
          <Key className="bg-action">New in B</Key>
          <Key className="border border-dashed border-control">Only in A</Key>
          <span>A number stands for that many folded nodes. Click it to open them.</span>
        </div>
        <p data-testid="node" className="mt-3 min-h-12 border-t border-line pt-3 break-words">
          {!picked ? <span className="text-soft">Point at a node to see what it holds.</span> : (
            <>
              <strong className="font-semibold">{picked.fold ? `${n(picked.fold.nodes)} folded nodes` : picked.node.kind === 'leaf' ? 'A piece of text' : 'A branch'}</strong>, {STATUS[picked.status]}, made in version {picked.node.birth}. It covers {plural(picked.node.length, 'character')}: “{textOf(picked.node, 90).replace(/\s+/g, ' ')}{picked.node.length > 90 && '…'}”
            </>
          )}
        </p>
      </div>
    </section>
  )
}

function Pick({ name, value, most, note, onChange }: { name: string; value: number; most: number; note: string; onChange(v: number): void }) {
  return (
    <label className="grid grid-cols-[15rem_minmax(0,1fr)] items-center gap-4 max-sm:grid-cols-1 max-sm:gap-1">
      <span><b className="mr-2 rounded-[5px] bg-ink px-1.5 font-medium text-(--bg)">{name}</b>Version {value}{note && <span className="text-soft">, {note}</span>}</span>
      <input type="range" min={0} max={most} value={value} aria-label={`Version ${name}`} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full accent-(--btn)" />
    </label>
  )
}

const n = (x: number) => x.toLocaleString('en')
const Key = ({ className, children }: { className: string; children: ReactNode }) => <span className="flex items-center gap-2"><span className={cx('size-3.5 rounded-[3px]', className)} />{children}</span>

function nodesIn(x: Node | null): number {
  return !x ? 0 : x.kind === 'leaf' ? 1 : 1 + nodesIn(x.left) + nodesIn(x.right)
}

/** The first `most` characters under a node. */
function textOf(x: Node, most: number): string {
  if (x.kind === 'leaf') return x.text.slice(0, most)
  const left = textOf(x.left, most)
  return left.length >= most ? left : left + textOf(x.right, most - left.length)
}
