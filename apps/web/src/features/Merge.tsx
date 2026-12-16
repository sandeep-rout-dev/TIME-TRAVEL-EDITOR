/** Brings another branch into the current one. Nothing is written to the history until the last button. */
import { type History, type MergePlan, planMerge, type Resolution } from '@rootline/core'
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react'
import { type RefObject, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { lineColour } from '../map/LineMap.tsx'
import { Button, cx, pressed, Tip } from '../ui/index.tsx'
import { KEYS, keysFor } from './commands.ts'
import { Line, type Stepper } from './Compare.tsx'
import { useBatches } from './useBatches.ts'
import { openFold } from './compare.ts'
import { type Mergeable, mergeBlocks, type MergeBlock } from './merge.ts'

/** By version being merged: one entry per conflict, null until it is settled. */
export type Choices = ReadonlyMap<number, readonly (Resolution | null)[]>

export function Merge({ history: h, revision, branches, theirs, onTheirs, choices, onChoices, onMerge, onClose, stepper }: {
  history: History
  revision: number
  branches: readonly Mergeable[]
  theirs: number | null
  onTheirs(version: number): void
  choices: Choices
  onChoices(c: Choices): void
  onMerge(theirs: number, resolutions: Resolution[]): void
  onClose(): void
  stepper: RefObject<Stepper | null>
}) {
  const ours = h.head.id
  const into = h.lineName(h.lineOf(ours))
  const plan = useMemo(() => (theirs === null ? null : planMerge(h, ours, theirs)), [h, revision, ours, theirs])
  const result = useMemo(() => (plan ? mergeBlocks(h, plan) : []), [h, plan])
  const [opened, setOpened] = useState<{ of: typeof result; blocks: MergeBlock[] } | null>(null)
  const blocks = opened?.of === result ? opened.blocks : result
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current!.focus(), [])
  const { limit, end, ensure } = useBatches(box, blocks.length, result)
  /** Own texts, kept while other choices are tried. */
  const own = useRef(new Map<string, string>())

  const conflicts = plan?.conflicts.length ?? 0
  const chosen = (theirs !== null && choices.get(theirs)) || []
  const left = (plan?.conflicts ?? []).filter((_, i) => (chosen[i] ?? null) === null).length
  const choose = (i: number, r: Resolution) => {
    if (typeof r === 'object') own.current.set(`${theirs}:${i}`, r.text)
    onChoices(new Map(choices).set(theirs!, plan!.conflicts.map((_, n) => (n === i ? r : chosen[n] ?? null))))
  }

  const now = useRef(-1)
  const [visiting, visit] = useState<{ conflict: number } | null>(null)
  useEffect(() => {
    const el = visiting && box.current!.querySelector<HTMLElement>(`[data-conflict="${visiting.conflict}"]`)
    el?.scrollIntoView({ block: 'center' })
    el?.focus({ preventScroll: true })
  }, [visiting])
  const go = (by: 1 | -1) => {
    if (conflicts === 0) return
    now.current = now.current === -1 ? (by === 1 ? 0 : conflicts - 1) : (now.current + by + conflicts) % conflicts
    ensure(blocks.findIndex((b) => b.kind === 'conflict' && b.index === now.current))
    visit({ conflict: now.current })
  }
  useImperativeHandle(stepper, () => ({ go }))
  useEffect(() => { now.current = -1 }, [plan])

  const branchesHere = h.children(ours).some((c) => h.parent(c) === ours)
  const replace = (i: number, by: MergeBlock[]) => setOpened({ of: result, blocks: blocks.toSpliced(i, 1, ...by) })
  const openGap = (from: number) => {
    const i = blocks.findIndex((b) => b.kind === 'row' && b.cells[0]!.some((p) => p.kind === 'gap' && p.from === from))
    const b = blocks[i]
    if (b?.kind !== 'row') return
    replace(i, [{ ...b, cells: b.cells.map((c) => c!.map((p) => (p.kind === 'gap' && p.from === from ? { kind: 'same', text: h.version(ours).rope.slice(p.from, p.to) } : p))) }])
  }

  const latestGap = useRef(openGap)
  latestGap.current = openGap
  const onGap = useCallback((from: number) => latestGap.current(from), [])

  return (
    <div className="flex h-full min-h-0 flex-col bg-sheet">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2">
        {theirs !== null && (
          <label className="flex min-w-0 items-center gap-2">
            Merge
            <select aria-label="Branch to merge" value={theirs} onChange={(e) => onTheirs(Number(e.target.value))} className="h-9 min-w-0 truncate rounded-control border border-control bg-sheet px-2 font-semibold">
              {branches.map((b) => <option key={b.line} value={b.version}>{h.lineName(b.line)}</option>)}
            </select>
            into <strong className="truncate font-semibold" style={{ color: lineColour(h, h.lineOf(ours)) }}>{into}</strong>
          </label>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          {plan && <span role="status" className="mr-1 text-soft">{conflicts === 0 ? 'No conflicts' : left === 0 ? 'All conflicts settled' : `${left} ${left === 1 ? 'conflict' : 'conflicts'} to settle`}</span>}
          {conflicts > 0 && <>
            <Tip text={`Previous conflict (${keysFor(KEYS.previous)})`}><Button kind="quiet" icon aria-label="Previous conflict" onClick={() => go(-1)}><ArrowUp size={16} /></Button></Tip>
            <Tip text={`Next conflict (${keysFor(KEYS.next)})`}><Button kind="quiet" icon aria-label="Next conflict" onClick={() => go(1)}><ArrowDown size={16} /></Button></Tip>
          </>}
          <Tip text="Back to writing (Esc)"><Button kind="quiet" icon aria-label="Close merge" onClick={onClose}><X size={17} /></Button></Tip>
        </div>
      </div>
      <div ref={box} role="region" aria-label="Merge result" tabIndex={0} className="prose-size min-h-0 flex-1 overflow-y-auto px-4 pt-6 pb-16 -outline-offset-2">
        <div className="mx-auto max-w-[62ch]">
          {!plan && <p className="py-10 text-center text-soft">{h.lines().length === 1 ? 'There is no other branch to merge. Going back and typing starts one.' : `Everything in the other branches is already in ${into}.`}</p>}
          {plan && conflicts === 0 && plan.takeTheirs.length === 0 && <p className="py-10 text-center text-soft">Both branches have the same text already. Merging only joins them on the map.</p>}
          {blocks.slice(0, limit).map((x, i) => (x.kind === 'fold' ? (
            <div key={`${x.from}:fold`} className="my-3 flex items-center gap-3 text-[15px] text-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
              <button type="button" className="rounded-control px-2 hover:bg-bg" onClick={() => replace(i, openFold(h.text(ours), x, 1))}>Show {x.paragraphs} unchanged paragraphs</button>
            </div>
          ) : x.kind === 'row' ? (
            <Line key={i} parts={x.cells[0]!} onGap={onGap} />
          ) : (
            <ConflictCard key={`${theirs}:${x.index}`} h={h} plan={plan!} index={x.index} choice={chosen[x.index] ?? null} mine={own.current.get(`${theirs}:${x.index}`)} onChoose={(r) => choose(x.index, r)} />
          )))}
          <div ref={end} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-line px-3 py-2">
        <span className="mr-auto text-soft">{plan && branchesHere ? `This starts a new branch from version ${ours}. ` : ''}Nothing changes until you merge.</span>
        <div className="flex gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button kind="primary" disabled={!plan || left > 0} onClick={() => onMerge(theirs!, plan!.conflicts.map((_, i) => chosen[i]!))}>Merge</Button>
        </div>
      </div>
    </div>
  )
}

function ConflictCard({ h, plan, index, choice, mine, onChoose }: { h: History; plan: MergePlan; index: number; choice: Resolution | null; /** What the writer wrote here earlier. */ mine: string | undefined; onChoose(r: Resolution): void }) {
  const { base, ours, theirs } = plan.conflicts[index]!
  const own = typeof choice === 'object' && choice !== null ? choice.text : null
  const side = (text: string, version: number, kept: boolean) => {
    const line = h.lineOf(version)
    return (
      <div className="border-l-4 py-0.5 pl-3" style={{ borderColor: lineColour(h, line) }}>
        <div className="text-sm font-semibold" style={{ color: lineColour(h, line) }}>{h.lineName(line)}</div>
        {/* Blank lines at the ends are kept in the text, but shown they would only look like a mistake. */}
        <div className={cx('break-words whitespace-pre-wrap', !kept && 'text-soft line-through')}>{text.trim() ? text.replace(/^\n+|\n+$/g, '') : <span className="text-soft italic">{text ? 'Only space here' : 'Nothing here'}</span>}</div>
      </div>
    )
  }
  const option = (r: 'ours' | 'theirs' | 'both', label: string) => (
    <Button aria-pressed={choice === r} className={cx(pressed, 'max-w-full')} onClick={() => onChoose(r)}>{choice === r && <Check size={15} />}<span className="truncate">{label}</span></Button>
  )
  return (
    <section data-conflict={index} tabIndex={-1} aria-label={`Conflict ${index + 1} of ${plan.conflicts.length}`} className="my-3 flex flex-col gap-3 rounded-panel border border-control bg-bg p-4">
      <div className="text-[15px]">
        <strong className="font-semibold">Conflict {index + 1} of {plan.conflicts.length}.</strong>{' '}
        {base.trim() ? <>Both branches changed “{base.trim().length > 60 ? `${base.trim().slice(0, 60)}…` : base.trim()}”.</> : 'Both branches wrote something here.'}
      </div>
      {side(ours, plan.ours, choice === null || choice === 'ours' || choice === 'both')}
      {side(theirs, plan.theirs, choice === null || choice === 'theirs' || choice === 'both')}
      <div className="flex flex-wrap gap-2 text-[15px]">
        {option('ours', `Keep ${h.lineName(h.lineOf(plan.ours))}`)}
        {option('theirs', `Keep ${h.lineName(h.lineOf(plan.theirs))}`)}
        {option('both', 'Keep both')}
        <Button aria-pressed={own !== null} className={pressed} onClick={() => { if (own === null) onChoose({ text: mine ?? ours + theirs }) }}>{own !== null && <Check size={15} />}Write my own</Button>
      </div>
      {choice === 'both' && (
        <div className="border-l-4 border-ink py-0.5 pl-3">
          <div className="text-sm font-semibold">Together</div>
          <div data-testid="joined" className="break-words whitespace-pre-wrap">{(ours + theirs).replace(/^\n+|\n+$/g, '')}</div>
        </div>
      )}
      {own !== null && (
        <textarea
          aria-label={`Your own text for conflict ${index + 1}`} value={own} autoFocus onChange={(e) => onChoose({ text: e.target.value })}
          className="field-sizing-content max-h-72 min-h-20 w-full resize-y rounded-control border border-control bg-sheet px-3 py-2"
        />
      )}
    </section>
  )
}
