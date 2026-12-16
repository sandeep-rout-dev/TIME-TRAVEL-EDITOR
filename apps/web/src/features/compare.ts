/**
 * Turns the difference between two versions into what the compare screen shows: the changed
 * paragraphs with one unchanged paragraph around them, and folds for everything else.
 */
import { diff, type History, readable } from '@rootline/core'

export type Part =
  | { kind: 'same'; text: string }
  /** `change` counts the changes from 0. A removed or added line end is part of the text. */
  | { kind: 'del' | 'add'; text: string; change: number }
  /** Unchanged text left out of a long paragraph: its place in the second version. */
  | { kind: 'gap'; from: number; to: number }

/** Two cells side by side (null where a side has nothing), or one cell inline. */
export interface Row { kind: 'row'; cells: (Part[] | null)[]; /** Its first change. */ change: number | null }
/** Unchanged paragraphs, as a range of the second version. */
export interface Fold { kind: 'fold'; paragraphs: number; from: number; to: number }
export type Block = Row | Fold
export type Layout = 'side' | 'inline'

/** An unchanged stretch longer than this is shortened to its two ends. */
const LONG = 600
const END = 200

/** Start of the line after `at`, or `end`. */
export const nextLine = (text: string, at: number, end: number) => {
  const i = text.indexOf('\n', at)
  return i === -1 || i >= end ? end : i + 1
}

/** Start of the line that `at` is in. */
export const lineStart = (text: string, at: number) => (at === 0 ? 0 : text.lastIndexOf('\n', at - 1) + 1)

function countParagraphs(text: string, from: number, to: number): number {
  let n = 0
  for (let at = from; at < to;) {
    const end = nextLine(text, at, to)
    if (text.slice(at, end).trim() !== '') n++
    at = end
  }
  return n
}

export const same = (text: string, from: number, to: number): Part[] => {
  if (to - from <= LONG) return [{ kind: 'same', text: text.slice(from, to) }]
  // Never between the two halves of an emoji.
  const whole = (at: number) => (/[\uDC00-\uDFFF]/.test(text[at]!) ? at + 1 : at)
  const [a, b] = [whole(from + END), whole(to - END)]
  return [{ kind: 'same', text: text.slice(from, a) }, { kind: 'gap', from: a, to: b }, { kind: 'same', text: text.slice(b, to) }]
}

const firstChange = (cells: (Part[] | null)[]) => {
  for (const c of cells) for (const p of c ?? []) if ('change' in p) return p.change
  return null
}

export const row = (cells: (Part[] | null)[]): Row => ({ kind: 'row', cells, change: firstChange(cells) })

/**
 * Whole unchanged lines: those up to the paragraph next to each change, one by one, and a
 * fold for the rest. The first and last stretch of a text have a change on one side only.
 */
export function foldLines(text: string, from: number, to: number, isFirst: boolean, isLast: boolean): ({ from: number; to: number } | Fold)[] {
  let top = from
  if (!isFirst) for (let blank = true; blank && top < to;) {
    const end = nextLine(text, top, to)
    blank = text.slice(top, end).trim() === ''
    top = end
  }
  let bottom = to
  if (!isLast) for (let blank = true; blank && bottom > top;) {
    const start = Math.max(top, lineStart(text, bottom - 1))
    blank = text.slice(start, bottom).trim() === ''
    bottom = start
  }
  const paragraphs = countParagraphs(text, top, bottom)
  if (paragraphs < 2) [top, bottom] = [to, to]
  const out: ({ from: number; to: number } | Fold)[] = []
  const each = (at: number, end: number) => {
    while (at < end) {
      const next = nextLine(text, at, end)
      out.push({ from: at, to: next })
      at = next
    }
  }
  each(from, top)
  if (bottom > top) out.push({ kind: 'fold', paragraphs, from: top, to: bottom })
  each(bottom, to)
  return out
}

export function compareBlocks(h: History, a: number, b: number, by: 'word' | 'char', layout: Layout): { changes: number; blocks: Block[] } {
  const raw = diff(h, a, b, { granularity: by })
  const changes = by === 'word' ? readable(h, a, raw) : raw
  const blocks: Block[] = []
  const before = h.text(a)
  const after = h.text(b)
  // In very repetitive text, two routes to the same words can still give a diff.
  if (changes.length === 0 || before === after) return { changes: 0, blocks }
  const unchanged = (from: number, to: number) => {
    const parts = same(after, from, to)
    blocks.push(row(layout === 'side' ? [parts, parts] : [parts]))
  }

  // The paragraphs being put together since the two sides last ended a line at the same place.
  let left: Part[][] = [[]]
  let right: Part[][] = [[]]
  /** Paragraphs with text in common: these face each other. */
  let facing: [number, number][] = []
  const empty = () => left.length === 1 && right.length === 1 && left[0]!.length === 0 && right[0]!.length === 0
  const flush = () => {
    let l = 0
    let r = 0
    const emit = (toL: number, toR: number) => {
      while (l < toL || r < toR) blocks.push(row([l < toL ? left[l++]! : null, r < toR ? right[r++]! : null]))
    }
    if (left.at(-1)!.length === 0) left.pop()
    if (right.at(-1)!.length === 0) right.pop()
    if (layout === 'inline') for (const parts of left) blocks.push(row([parts]))
    else {
      for (const [fl, fr] of facing) {
        if (fl < l || fr < r) continue
        emit(fl, fr)
        emit(fl + 1, fr + 1)
      }
      emit(left.length, right.length)
    }
    left = [[]]
    right = [[]]
    facing = []
  }

  const changed = (kind: 'del' | 'add', text: string, change: number) => {
    const lines = layout === 'inline' || kind === 'del' ? left : right
    for (let at = 0; at < text.length;) {
      const end = nextLine(text, at, text.length)
      lines.at(-1)!.push({ kind, text: text.slice(at, end), change })
      if (text[end - 1] === '\n') lines.push([])
      at = end
    }
  }

  const shared = (from: number, to: number) => {
    if (from === to) return
    const parts = same(after, from, to)
    left.at(-1)!.push(...parts)
    if (layout === 'inline') return
    right.at(-1)!.push(...parts)
    if (after.slice(from, to).trim() !== '') facing.push([left.length - 1, right.length - 1])
  }

  const lines = (from: number, to: number, isFirst: boolean, isLast: boolean) => {
    for (const x of foldLines(after, from, to, isFirst, isLast)) {
      if ('kind' in x) blocks.push(x)
      else unchanged(x.from, x.to)
    }
  }

  let at = 0
  for (let i = 0; i <= changes.length; i++) {
    const c = changes[i]
    const end = c ? c.bFrom : after.length
    const isLast = !c
    let start = at
    if (!empty()) {
      start = nextLine(after, at, end)
      shared(at, start)
      if (after[start - 1] === '\n' && start > at) flush()
    }
    if (empty()) {
      const last = isLast ? end : Math.max(start, lineStart(after, end))
      if (last > start) lines(start, last, i === 0, isLast)
      shared(last, end)
    }
    if (!c) break
    changed('del', before.slice(c.aFrom, c.aTo), i)
    changed('add', after.slice(c.bFrom, c.bTo), i)
    at = c.bTo
  }
  flush()
  return { changes: changes.length, blocks }
}

/** The fold's first `lines` lines as one row, then a fold of what is left. */
export function openFold(text: string, { from, to }: Fold, columns: 1 | 2, lines = 200): Block[] {
  let end = from
  for (let i = 0; i < lines && end < to; i++) end = nextLine(text, end, to)
  const parts: Part[] = [{ kind: 'same', text: text.slice(from, end) }]
  const out: Block[] = [{ kind: 'row', cells: columns === 2 ? [parts, parts] : [parts], change: null }]
  if (end < to) out.push({ kind: 'fold', paragraphs: countParagraphs(text, end, to), from: end, to })
  return out
}

/** The two versions being compared, and which of them the map moves. */
export interface Ends { a: number; b: number; active: 'a' | 'b' }

/** Compares the version at `at` with the latest, the nearest earlier bookmark, or the one before. */
export function startingEnds(h: History, at: number): Ends {
  const latest = h.size - 1
  if (at !== latest) return { a: at, b: latest, active: 'b' }
  const parent = h.parent(at)
  let v = parent
  while (v !== null && h.version(v).label === undefined) v = h.parent(v)
  return { a: v ?? parent ?? at, b: at, active: 'a' }
}
