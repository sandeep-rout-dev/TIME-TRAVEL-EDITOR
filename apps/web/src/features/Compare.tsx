/** Two versions next to each other, with what changed marked. The map moves whichever end is chosen. */
import type { History } from '@rootline/core'
import { ArrowDown, ArrowLeftRight, ArrowUp, X } from 'lucide-react'
import { type RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { lineColour, when } from '../map/LineMap.tsx'
import { Button, Choice, cx, Tip, useWide } from '../ui/index.tsx'
import { KEYS, keysFor } from './commands.ts'
import { type Block, compareBlocks, type Ends, type Layout, openFold, type Part } from './compare.ts'

/** Moves between changes or conflicts; filled in by the screen that is open. */
export interface Stepper { go(by: 1 | -1): void }

const BATCH = 200

export function Compare({ history: h, revision, ends, onEnds, onClose, stepper }: {
  history: History; revision: number; ends: Ends; onEnds(e: Ends): void; onClose(): void; stepper: RefObject<Stepper | null>
}) {
  const wide = useWide(768)
  const [chosen, choose] = useState<Layout>('side')
  const [by, setBy] = useState<'word' | 'char'>('word')
  const layout = wide ? chosen : 'inline'
  const { a, b, active } = ends
  const result = useMemo(() => compareBlocks(h, a, b, by, layout), [h, revision, a, b, by, layout])
  // What the reader has opened, and where they are, belong to one comparison only.
  const [opened, setOpened] = useState<{ of: typeof result; blocks: Block[] } | null>(null)
  const [place, setPlace] = useState<{ of: typeof result; change: number; limit: number } | null>(null)
  const blocks = opened?.of === result ? opened.blocks : result.blocks
  const change = place?.of === result ? place.change : -1
  const limit = place?.of === result ? place.limit : BATCH
  const box = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => box.current!.focus(), [])

  const go = (step: 1 | -1) => {
    if (result.changes === 0) return
    const next = change === -1 ? (step === 1 ? 0 : result.changes - 1) : (change + step + result.changes) % result.changes
    const row = blocks.findLastIndex((x) => x.kind === 'row' && x.change !== null && x.change <= next)
    setPlace({ of: result, change: next, limit: Math.max(limit, row + BATCH) })
  }
  useImperativeHandle(stepper, () => ({ go }))
  useEffect(() => {
    if (change >= 0) box.current!.querySelector('.this-change')?.scrollIntoView({ block: 'center' })
  }, [result, change])

  const more = () => setPlace({ of: result, change, limit: limit + BATCH })
  const moreRef = useRef(more)
  moreRef.current = more
  const hasMore = blocks.length > limit
  useEffect(() => {
    if (!hasMore) return
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) moreRef.current() }, { root: box.current, rootMargin: '600px' })
    o.observe(end.current!)
    return () => o.disconnect()
  }, [hasMore, limit, result])

  const open = (i: number, replacement: Block[]) => setOpened({ of: result, blocks: blocks.toSpliced(i, 1, ...replacement) })
  const openGap = (i: number, from: number) => {
    const row = blocks[i]!
    if (row.kind !== 'row') return
    const fill = (p: Part): Part => (p.kind === 'gap' && p.from === from ? { kind: 'same', text: h.version(b).rope.slice(p.from, p.to) } : p)
    open(i, [{ ...row, cells: row.cells.map((c) => c && c.map(fill)) }])
  }

  const endButton = (which: 'a' | 'b') => {
    const id = ends[which]
    const line = h.lineOf(id)
    return (
      <Tip text={active === which ? 'Pick this version on the map' : `Choose ${which.toUpperCase()} on the map`}>
        <button
          type="button" aria-pressed={active === which} onClick={() => onEnds({ ...ends, active: which })}
          className={cx('flex min-w-0 items-center gap-2 rounded-control border px-2 py-1 text-left', active === which ? 'border-action outline outline-1 outline-action' : 'border-control hover:bg-bg')}
        >
          <span className="rounded-[5px] bg-ink px-1.5 font-semibold text-bg">{which.toUpperCase()}</span>{' '}
          <span className="whitespace-nowrap">Version {id}</span>{' '}
          <span className="hidden truncate text-soft sm:inline"><span style={{ color: lineColour(h, line) }}>{h.lineName(line)}</span>, {when(h.version(id).updatedAt)}</span>
        </button>
      </Tip>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-sheet">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {endButton('a')}
          <Tip text="Swap A and B"><Button kind="quiet" icon aria-label="Swap A and B" onClick={() => onEnds({ a: b, b: a, active: active === 'a' ? 'b' : 'a' })}><ArrowLeftRight size={16} /></Button></Tip>
          {endButton('b')}
        </div>
        {wide && <Choice label="Layout" value={chosen} onChange={choose} options={[['side', 'Side by side'], ['inline', 'Inline']]} />}
        <Choice label="Compare by" value={by} onChange={setBy} options={[['word', 'Words'], ['char', 'Letters']]} />
        <div className="ml-auto flex items-center gap-0.5">
          <span role="status" data-testid="changes" className="mr-1 text-soft">
            {change >= 0 ? `${change + 1} of ${result.changes}` : result.changes === 1 ? '1 change' : `${result.changes} changes`}
          </span>
          <Tip text={`Previous change (${keysFor(KEYS.previous)})`}><Button kind="quiet" icon aria-label="Previous change" disabled={result.changes === 0} onClick={() => go(-1)}><ArrowUp size={16} /></Button></Tip>
          <Tip text={`Next change (${keysFor(KEYS.next)})`}><Button kind="quiet" icon aria-label="Next change" disabled={result.changes === 0} onClick={() => go(1)}><ArrowDown size={16} /></Button></Tip>
          <Tip text="Back to writing (Esc)"><Button kind="quiet" icon aria-label="Close compare" onClick={onClose}><X size={17} /></Button></Tip>
        </div>
      </div>
      <div ref={box} role="region" aria-label="Comparison" tabIndex={0} className="prose-size min-h-0 flex-1 overflow-y-auto px-4 pt-6 pb-24 -outline-offset-2">
        <div className={cx('mx-auto', layout === 'side' ? 'max-w-[130ch]' : 'max-w-[62ch]')}>
          {result.changes === 0 && <p className="py-10 text-center text-soft">{a === b ? 'A and B are the same version. ' : ''}These two versions have the same text.</p>}
          {blocks.slice(0, limit).map((x, i) => (x.kind === 'fold' ? (
            <div key={`${x.from}:fold`} className="my-3 flex items-center gap-3 text-[15px] text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
              <button type="button" className="rounded-control px-2 hover:bg-bg" onClick={() => open(i, openFold(h.text(b), x, layout === 'side' ? 2 : 1))}>Show {x.paragraphs} unchanged paragraphs</button>
            </div>
          ) : (
            <div key={i} data-testid="row" className={cx('grid', layout === 'side' && 'grid-cols-2 gap-x-8')}>
              {x.cells.map((c, side) => <div key={side} className={cx('min-w-0 whitespace-pre-wrap break-words', side === 1 && 'border-l border-line pl-8')}>{c?.map((p, n) => <Piece key={n} part={p} now={change} onGap={(from) => openGap(i, from)} />)}</div>)}
            </div>
          )))}
          <div ref={end} />
        </div>
      </div>
    </div>
  )
}

export function Piece({ part: p, now, onGap }: { part: Part; now: number; onGap(from: number): void }) {
  if (p.kind === 'same') return p.text
  if (p.kind === 'gap') return <button type="button" aria-label={`Show ${p.to - p.from} more characters`} className="mx-1 rounded-control bg-bg px-2 text-soft hover:bg-line" onClick={() => onGap(p.from)}>…</button>
  const Tag = p.kind === 'del' ? 'del' : 'ins'
  // A line end is invisible, so a sign stands for one that was removed or added.
  return <Tag className={cx(p.kind === 'del' ? 'bg-del' : 'bg-add', p.change === now && 'this-change')}>{p.text.replace(/\n$/, '¶')}</Tag>
}
