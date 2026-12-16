/**
 * Where everything goes on the line map. Plain functions, so they can be tested without a
 * browser. Across: versions in the order they were made. Down: one row per line.
 */
import type { History } from '@rootline/core'

export interface Link { from: number; to: number; merge: boolean }

export interface MapLayout {
  h: History
  rows: number
  /** Row of each line. */
  rowOf: Map<number, number>
  /** Versions of each line, ascending. */
  members: Map<number, number[]>
  /** Where branches leave their origin, and where merges arrive. */
  links: Link[]
}

/** The visible part: `from` is the version at the left edge and may be fractional. */
export interface View { from: number; pxPerVersion: number; width: number }

/**
 * One mark on the map: a version, or several that would be too close together to tell apart.
 * A group can span two lines that share a row; `line` is then the first one.
 */
export interface Stop { line: number; row: number; versions: number[]; x: number }

export const MIN_GAP = 10

/** O(versions + lines × rows). */
export function layoutMap(h: History): MapLayout {
  const members = new Map<number, number[]>(h.lines().map((l) => [l, []]))
  const ends = new Map<number, number>()
  const links: Link[] = []
  for (let id = 0; id < h.size; id++) {
    const line = h.lineOf(id)
    const [parent, source] = h.version(id).parents
    members.get(line)!.push(id)
    ends.set(line, id)
    if (line === id && parent !== undefined) links.push({ from: parent, to: id, merge: false })
    if (source !== undefined) {
      links.push({ from: source, to: id, merge: true })
      ends.set(h.lineOf(source), id)
    }
  }
  // Each line takes the highest row that is free from its origin on. Main comes first, so it is on top.
  const rowOf = new Map<number, number>()
  const busyUntil: number[] = []
  for (const line of h.lines()) {
    const start = h.parent(line) ?? 0
    let row = busyUntil.findIndex((end) => end < start)
    if (row === -1) row = busyUntil.length
    rowOf.set(line, row)
    busyUntil[row] = ends.get(line)!
  }
  return { h, rows: busyUntil.length, rowOf, members, links }
}

/** Index of the first value that is at least `v`. */
function lowerBound(sorted: readonly number[], v: number): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid]! < v) lo = mid + 1
    else hi = mid
  }
  return lo
}

export const xOf = (view: View, id: number) => (id - view.from) * view.pxPerVersion

/**
 * The stops to draw. Versions are grouped in fixed blocks whose size depends only on the
 * zoom, so panning never regroups them. Versions in `keep` always get a stop of their own.
 */
export function stopsIn(l: MapLayout, view: View, keep: ReadonlySet<number>): Stop[] {
  let block = 1
  while (block * view.pxPerVersion < MIN_GAP) block *= 2
  const first = Math.floor(view.from / block) * block
  const last = Math.ceil((view.from + view.width / view.pxPerVersion + 1) / block) * block
  const stops: Stop[] = []
  const groups = new Map<string, Stop>()
  for (const [line, ids] of l.members) {
    const row = l.rowOf.get(line)!
    let group: Stop | null = null
    let groupBlock = -1
    for (let i = lowerBound(ids, first); i < ids.length && ids[i]! < last; i++) {
      const id = ids[i]!
      if (keep.has(id)) {
        stops.push({ line, row, versions: [id], x: xOf(view, id) })
        continue
      }
      const b = Math.floor(id / block)
      if (!group || b !== groupBlock) {
        const key = `${row}:${b}`
        group = groups.get(key) ?? null
        if (!group) {
          group = { line, row, versions: [], x: xOf(view, b * block + (block - 1) / 2) }
          groups.set(key, group)
          stops.push(group)
        }
        groupBlock = b
      }
      group.versions.push(id)
    }
  }
  return stops
}

/** Whether a stop holds a version that `lit` picks out. */
export const litIn = (stop: Stop, lit: (version: number) => boolean) => stop.versions.some(lit)

/**
 * The version under the pointer, where `y` is measured from the middle of the top row.
 * Distance down counts four times as much, so a drag stays on its line.
 */
export function pick(stops: readonly Stop[], view: View, x: number, y: number, rowHeight: number): number | null {
  let best: number | null = null
  let distance = Infinity
  for (const s of stops) {
    const dy = 4 * (s.row * rowHeight - y)
    if (dy * dy >= distance) continue
    for (const id of s.versions) {
      const d = (xOf(view, id) - x) ** 2 + dy * dy
      if (d < distance) {
        distance = d
        best = id
      }
    }
  }
  return best
}

/** Where an arrow key leads from a version. Stays put when there is nowhere to go. */
export function step(l: MapLayout, id: number, dir: 'back' | 'forward' | 'up' | 'down' | 'start' | 'end'): number {
  const line = l.h.lineOf(id)
  const ids = l.members.get(line)!
  if (dir === 'start') return 0
  if (dir === 'end') return ids.at(-1)!
  if (dir === 'back') return l.h.parent(id) ?? id
  if (dir === 'forward') return ids[lowerBound(ids, id) + 1] ?? id
  const row = l.rowOf.get(line)! + (dir === 'up' ? -1 : 1)
  let best = id
  let distance = Infinity
  for (const [other, versions] of l.members) {
    if (l.rowOf.get(other) !== row) continue
    const i = lowerBound(versions, id)
    for (const v of [versions[i - 1], versions[i]]) {
      if (v !== undefined && Math.abs(v - id) < distance) {
        distance = Math.abs(v - id)
        best = v
      }
    }
  }
  return best
}
