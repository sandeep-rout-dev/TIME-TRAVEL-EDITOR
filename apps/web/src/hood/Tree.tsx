/** Draws the trees of two versions. One node at a time can be chosen, with the pointer or the arrow keys. */
import type { Node } from '@rootline/core'
import { type KeyboardEvent, useMemo, useRef } from 'react'
import { cx } from '../ui/index.tsx'
import type { ShownNode, ShownTree } from './tree.ts'

export const COLUMN = 78
const ROW = 62
export const EDGE = 46

const FILL = { shared: 'var(--sheet)', old: 'var(--sheet)', fresh: 'var(--line-1)' }
const STROKE = { shared: 'var(--ink)', old: 'var(--control)', fresh: 'var(--line-1)' }

/** A leaf's text on one short line. */
const brief = (text: string) => {
  const t = text.replace(/\n/g, '¶').trim()
  const cut = Array.from(t).slice(0, 7).join('')
  return cut.length < t.length ? `${cut}…` : t || '␣'
}

export function Tree({ tree, names, chosen, onChoose, onOpen }: {
  tree: ShownTree
  /** Names of the two roots. */
  names: ReadonlyMap<Node, string>
  chosen: Node | null
  onChoose(n: Node): void
  onOpen(n: Node): void
}) {
  const svg = useRef<SVGSVGElement>(null)
  /** Reading order for the arrow keys: from the top row down, left to right. */
  const order = useMemo(() => [...tree.nodes].sort((a, b) => a.row - b.row || a.column - b.column), [tree])
  const at = (n: ShownNode) => ({ x: EDGE + n.column * COLUMN, y: 40 + n.row * ROW })
  const width = 2 * EDGE + Math.max(0, tree.columns - 1) * COLUMN
  const height = 80 + Math.max(0, tree.rows - 1) * ROW
  const focus = (n: ShownNode) => {
    onChoose(n.node)
    svg.current!.querySelector<SVGGElement>(`[data-node="${tree.nodes.indexOf(n)}"]`)?.focus()
  }
  const onKeyDown = (e: KeyboardEvent, n: ShownNode) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const i = order.indexOf(n)
    const to = { ArrowRight: order[i + 1], ArrowLeft: order[i - 1], Home: order[0], End: order.at(-1), ArrowDown: child(n), ArrowUp: parent(n) }[e.key]
    if ((e.key === 'Enter' || e.key === ' ') && n.fold) onOpen(n.node)
    else if (to) focus(to)
    else if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
  }
  const child = (n: ShownNode) => { const l = tree.links.find((k) => tree.nodes[k.from] === n); return l && tree.nodes[l.to] }
  const parent = (n: ShownNode) => { const l = tree.links.find((k) => tree.nodes[k.to] === n); return l && tree.nodes[l.from] }
  const entry = tree.nodes.some((n) => n.node === chosen) ? chosen : order[0]?.node

  return (
    <svg ref={svg} width={width} height={height} role="group" aria-label="Tree of nodes. Arrow keys move between them." className="mx-auto block">
      {tree.links.map((l) => {
        const [a, b] = [at(tree.nodes[l.from]!), at(tree.nodes[l.to]!)]
        return <path key={`${l.from}-${l.to}`} d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke={l.fresh ? 'var(--line-1)' : 'var(--control)'} strokeWidth={l.fresh ? 2.5 : 1.5} />
      })}
      {tree.nodes.map((n, i) => {
        const { x, y } = at(n)
        const leaf = n.node.kind === 'leaf'
        const ink = n.status === 'fresh' ? 'var(--on)' : n.status === 'old' ? 'var(--soft)' : 'var(--ink)'
        const text = n.fold ? n.fold.nodes.toLocaleString('en') : leaf && n.node.kind === 'leaf' ? brief(n.node.text) : ''
        const name = names.get(n.node)
        const w = n.fold ? 58 : leaf ? 70 : 24
        return (
          <g
            key={i} data-node={i} data-status={n.status} tabIndex={n.node === entry ? 0 : -1} role="button" aria-label={describe(n, name)} aria-pressed={n.node === chosen}
            className="cursor-pointer outline-none [&:focus-visible>.halo]:opacity-100" onPointerEnter={() => onChoose(n.node)} onFocus={() => onChoose(n.node)}
            onClick={() => (n.fold ? onOpen(n.node) : onChoose(n.node))} onKeyDown={(e) => onKeyDown(e, n)}
          >
            <rect className={cx('halo', n.node !== chosen && 'opacity-0')} x={x - w / 2 - 5} y={y - 17} width={w + 10} height={34} rx={9} fill="var(--find)" />
            {name && <text x={x} y={y - 21} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--ink)">{name}</text>}
            {n.fold && <rect x={x - w / 2 + 4} y={y - 8} width={w} height={24} rx={5} fill="var(--bg)" stroke={STROKE[n.status]} strokeWidth={1.2} />}
            <rect x={x - w / 2} y={y - 12} width={w} height={24} rx={leaf || n.fold ? 5 : 12} fill={FILL[n.status]} stroke={STROKE[n.status]} strokeWidth={n.status === 'shared' ? 2 : 1.4} strokeDasharray={n.status === 'old' ? '4 3' : undefined} />
            {text && <text x={x} y={y + 4.5} textAnchor="middle" fontSize={12.5} fill={ink}>{text}</text>}
          </g>
        )
      })}
    </svg>
  )
}

export const STATUS = { shared: 'in both versions, stored once', old: 'only in A', fresh: 'new in B' }

function describe(n: ShownNode, name: string | undefined): string {
  const what = n.fold ? `${n.fold.nodes} nodes, folded` : n.node.kind === 'leaf' ? `Text “${brief(n.node.text)}”` : 'Branch'
  return `${name ? `Top of ${name}. ` : ''}${what}, ${STATUS[n.status]}`
}
