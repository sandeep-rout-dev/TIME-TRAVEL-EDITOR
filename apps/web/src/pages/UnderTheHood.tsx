/** Real figures for one stored document, and the trees of two of its versions. */
import { Census, type DocMeta, type History, magnify, type Node } from '@rootline/core'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Comparison, MEASURED } from '../charts/Comparison.tsx'
import { plural, storage } from '../engine/app.ts'
import { readDocument } from '../engine/read.ts'
import { buildSample } from '../features/sample.ts'
import { COLUMN, EDGE, STATUS, Tree } from '../hood/Tree.tsx'
import { fitLimit, shownTree } from '../hood/tree.ts'
import { LineMap } from '../map/LineMap.tsx'
import { Button, Choice, cx } from '../ui/index.tsx'
import { Frame } from './Frame.tsx'

const SLICE = 4
/** Pieces of this size make a tree of a short text. The editor itself uses 256. */
const SMALL = 16
/** Rebuilding more than this in small pieces would take too long for one step. Every version counts, not only the newest. */
const MAGNIFY = { characters: 20_000, versions: 2000 }
/** With fewer nodes than this there is little to see as stored. */
const FEW = 12

export function UnderTheHood() {
  /** Null: the newest document, whichever that is. */
  const [id, setId] = useState(() => new URLSearchParams(location.search).get('doc'))
  const [docs, setDocs] = useState<DocMeta[] | null>(null)
  const [read, setRead] = useState<{ id: string | null; history: History } | null>(null)
  const [problem, setProblem] = useState('')
  const doc = docs?.find((d) => (id === null ? true : d.id === id)) ?? null
  const missing = docs !== null && id !== null && !doc
  const sample = docs?.length === 0 && !missing

  useEffect(() => {
    document.title = 'Under the hood · Rootline'
    storage().list().then(setDocs, (e) => setProblem(`Your documents could not be listed (${say(e)}).`))
  }, [])
  useEffect(() => {
    if (!docs || missing) return
    if (!doc) return setRead({ id: null, history: buildSample() })
    let mine = true
    setRead(null)
    setProblem('')
    readDocument(storage(), doc.id).then(
      ({ history }) => { if (mine) setRead({ id: doc.id, history }) },
      (e) => { if (mine) setProblem(`This document could not be read (${say(e)}).`) },
    )
    return () => { mine = false }
  }, [docs, doc?.id, missing])
  const trouble = missing ? 'That document isn’t on this device. It may have been deleted, or written in another browser.' : problem

  return (
    <Frame>
      <main id="main" className="mx-auto max-w-6xl px-5 pt-8">
        <h1 className="text-4xl font-bold tracking-tight">Under the hood</h1>
        <p className="mt-3 max-w-[65ch] text-lg text-soft">Every version of a document is a tree of small nodes. Versions share the nodes they have in common, which is why keeping all of them takes so little space. These are the real figures and trees of {sample ? 'the sample text' : 'your document'}.</p>
        {docs && docs.length > 0 && (
          <label className="mt-6 flex flex-wrap items-center gap-3 text-base">
            Document
            <select
              value={doc?.id ?? ''} className="h-10 max-w-full truncate rounded-control border border-control bg-sheet px-2 font-semibold"
              onChange={(e) => {
                setId(e.target.value)
                window.history.replaceState(null, '', `?doc=${e.target.value}`)
              }}
            >
              {missing && <option value="" disabled>Choose one</option>}
              {docs.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </label>
        )}
        {trouble ? <p role="alert" className="mt-8 rounded-panel border border-line bg-del p-5">{trouble}</p>
          : !read ? <p role="status" className="mt-8 text-soft">Reading the document</p>
            : <Inside key={read.id ?? 'sample'} h={read.history} doc={doc} />}
        {MEASURED.cells.length > 0 && (
          <section aria-labelledby="beside" className="mt-14 max-w-3xl">
            <h2 id="beside" className="text-2xl font-bold tracking-tight">Beside simpler methods</h2>
            <p className="mt-3 text-soft">Measured on this project’s own laptop, not on your document. <a href="/docs/benchmarks#comparison" className="underline">How it was measured, and all results</a></p>
            <Comparison measures={['memory', 'open']} />
          </section>
        )}
      </main>
    </Frame>
  )
}

const say = (e: unknown) => (e instanceof Error ? e.message : String(e))

const size = (bytes: number) => (bytes < 1000 ? `${bytes} bytes` : bytes < 999_500 ? `${(bytes / 1000).toFixed(1)} KB` : `${(bytes / 1e6).toFixed(1)} MB`)

function Inside({ h, doc }: { h: History; doc: DocMeta | null }) {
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
      setFile(size((await storage().exportFile(doc!.id)).file.length))
    } catch (e) {
      setFile(`Could not be measured: ${e instanceof Error ? e.message : e}`)
    }
  }
  const n = (x: number) => x.toLocaleString('en')

  return (
    <>
      <dl aria-busy={!done} data-testid="figures" className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 border-t-[6px] border-action pt-5 md:grid-cols-4">
        <Figure name="Versions" value={n(h.size)} />
        <Figure name="Nodes stored" value={n(census.nodes)} note={`${n(census.references)} if nothing were shared (calculated)`} />
        <Figure name="Characters stored" value={n(census.characters)} note={`${n(census.copies)} in full copies (calculated)`} />
        <Figure name="Compressed file" value={file ?? (doc ? <Button className="my-0.5 font-sans text-[15px]" onClick={() => void measure()}>Measure</Button> : 'Not stored')} note="the whole history, as you would download it" />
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
  const [active, setActive] = useState<'a' | 'b'>('b')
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

  const target = useMemo(() => {
    let before: { b: number; pinned: number | null } | null = null
    const move = (v: number) => (active === 'a' ? pin(v) : setB(v))
    return {
      preview: (v: number) => { before ??= { b, pinned }; move(v) },
      land: (v: number) => { before = null; move(v) },
      cancelPreview: () => { if (before) { setB(before.b); pin(before.pinned) } before = null },
      focus: () => {},
    }
  }, [active])
  const marks = useMemo(() => ({ tags: a === b ? new Map([[a, 'A, B']]) : new Map([[a, 'A'], [b, 'B']]) }), [a, b])
  const picked = tree.nodes.find((x) => x.node === chosen)
  const total = tree.shared + tree.fresh

  return (
    <section aria-labelledby="trees" className="mt-14">
      <h2 id="trees" className="text-2xl font-bold tracking-tight">Two versions, one set of nodes</h2>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        {(['a', 'b'] as const).map((which) => (
          <button
            key={which} type="button" aria-pressed={active === which} onClick={() => setActive(which)}
            className={cx('flex items-center gap-2 rounded-control border bg-sheet px-2 py-1', active === which ? 'border-action outline outline-1 outline-action' : 'border-control hover:bg-bg')}
          >
            <span className="rounded-[5px] bg-ink px-1.5 font-semibold text-bg">{which.toUpperCase()}</span>
            <span>Version {which === 'a' ? a : b}{which === 'a' && pinned === null && a !== b && <span className="text-soft">, the one before</span>}</span>
          </button>
        ))}
        {pinned !== null && <Button kind="quiet" onClick={() => { pin(null); setActive('b') }}>Follow the one before</Button>}
        {canMagnify && <Choice label="View" value={small ? 'small' : 'real'} onChange={(v) => setSmall(v === 'small')} options={[['real', 'As stored'], ['small', 'Magnified']]} />}
      </div>
      <p className="mt-3 max-w-[75ch] text-soft" data-testid="view">
        {small
          ? `Magnified: the same versions rebuilt in pieces of up to ${SMALL} characters, so there is a tree to look at. The stored document uses pieces of up to ${h.maxLeaf}.`
          : `As stored: the document’s real nodes, in pieces of up to ${h.maxLeaf} characters.${canMagnify ? '' : ' This document, or an earlier version of it, is too long to magnify.'}`}
      </p>
      <div className="mt-4 h-48 overflow-hidden rounded-t-panel border border-line bg-bg">
        <LineMap history={h} revision={0} shown={active === 'a' ? a : b} target={target} marks={marks} inPage />
      </div>
      <div ref={box} className="overflow-x-auto border-x border-line bg-sheet px-2 py-4">
        {tree.nodes.length > 0
          ? <Tree tree={tree} names={names} chosen={picked ? chosen : null} onChoose={choose} onOpen={(x) => setOpened(new Set([...opened, x]))} />
          : <p className="p-8 text-center text-soft">Both versions are empty, so there are no nodes.</p>}
      </div>
      <div className="rounded-b-panel border border-line bg-sheet px-4 py-3">
        <p data-testid="sharing" className="font-semibold">
          {total === 0 ? `Version ${b} is empty.` : `Version ${b} shares ${n(tree.shared)} of its ${plural(total, 'node')} with version ${a}. ${n(tree.fresh)} ${tree.fresh === 1 ? 'is' : 'are'} new.`}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-soft">
          <Key className="border-2 border-ink bg-sheet">In both, stored once</Key>
          <Key className="bg-action">New in B</Key>
          <Key className="border border-dashed border-control bg-sheet">Only in A</Key>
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
