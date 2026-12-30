/**
 * Turning a History into storable records and back.
 *
 * Every rope node is stored once, under a numeric id, as
 *   leaf:   { id, birth, text, runs }
 *   branch: { id, birth, left, right }   (children by id)
 * Versions store the id of their root. Because versions share subtrees in memory, they
 * share records on disk too: saving a new version writes only its new nodes.
 *
 * Every record also carries a Merkle hash: a leaf hashes its own content, a branch hashes
 * its children's hashes, and a version stores its root's hash. A pointer swapped to another
 * valid node passes every structural check but not the hash.
 *
 * Loading trusts nothing. Every node is checked (types, leaf size, origin runs, balance,
 * no cycles, no stamps from the future, hash) and every version (parents exist and are older,
 * root hash matches).
 * Version ids are also birth stamps, so they cannot be renumbered; at the first bad version
 * the loader keeps everything before it and reports what was dropped.
 */
import type { EditSummary, Version } from '../history.ts'
import { History } from '../history.ts'
import { branchNode, leafNode, type Node, Rope } from '../rope.ts'

export interface NodeRecord {
  id: number
  birth: number
  /** Merkle hash of the subtree. */
  hash: number
  text?: string
  runs?: number[]
  left?: number
  right?: number
}

export interface VersionRecord {
  id: number
  root: number | null
  /** Hash of the root node (0 for an empty document). */
  rootHash: number
  parents: number[]
  createdAt: number
  updatedAt: number
  label?: string
  summary: EditSummary
}

/** What one save must write. Write it in a single transaction, then call `confirm`. */
export interface SaveBatch {
  nodes: NodeRecord[]
  versions: VersionRecord[]
  head: number
  nextNodeId: number
  /** Names given to lines (branches). Written in full each time; there are few. */
  lineNames: [number, string][]
}

export interface LoadInput {
  nodes: readonly unknown[]
  versions: readonly unknown[]
  head: number
  maxLeaf: number
  /** Missing in documents saved before lines had names. */
  lineNames?: unknown
  /** First id never used, if known. Unused nodes may be gone, so the records alone cannot tell. */
  nextNodeId?: number
}

export interface LoadReport {
  /** Versions loaded: ids 0 .. kept-1. */
  kept: number
  /** Stored versions that could not be loaded. */
  dropped: number
  /** Why loading stopped early, or null if everything loaded. */
  problem: string | null
}

export class CorruptDocumentError extends RangeError {
  override name = 'CorruptDocumentError'
}

// ---------------------------------------------------------------- hashing

/** 53-bit string hash (cyrb53 construction: two 32-bit lanes mixed with multiply-xorshift). */
export function hash53(text: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

const leafHash = (birth: number, text: string, runs: readonly number[]) => hash53(`L${birth}|${runs.join(',')}|${text}`)
const branchHash = (birth: number, left: number, right: number) => hash53(`B${birth}|${left}|${right}`)

// ---------------------------------------------------------------- saving

function versionRecord(v: Version, root: { id: number; hash: number } | null): VersionRecord {
  const rec: VersionRecord = {
    id: v.id, root: root?.id ?? null, rootHash: root?.hash ?? 0, parents: [...v.parents],
    createdAt: v.createdAt, updatedAt: v.updatedAt, summary: { ...v.summary },
  }
  if (v.label !== undefined) rec.label = v.label
  return rec
}

/**
 * Remembers what is already stored, so each save collects only new nodes and changed
 * versions. Saving is two-step: `collect()` builds a batch; after the batch is safely
 * written, `confirm(batch)` records it. If the write fails, nothing was confirmed and the
 * next `collect()` gathers everything again.
 */
export class HistoryWriter {
  private readonly history: History
  /** Stored nodes: id and Merkle hash. */
  private readonly stored = new Map<Node, { id: number; hash: number }>()
  /** The Version object last stored for each id. Versions are replaced, never mutated, so identity tells us whether one changed. */
  private readonly storedVersions: (Version | undefined)[] = []
  private nextId: number
  private readonly pending = new WeakMap<SaveBatch, { nodes: Map<Node, { id: number; hash: number }>; versions: Version[] }>()

  /**
   * `known.nodes`: nodes already in storage. `known.nextNodeId`: first free node id.
   * `known.versionsStored`: true when every current version is already in storage (after a load).
   */
  constructor(history: History, known?: { nodes: Map<Node, { id: number; hash: number }>; nextNodeId: number; versionsStored: boolean }) {
    this.history = history
    this.nextId = known?.nextNodeId ?? 0
    for (const [n, entry] of known?.nodes ?? []) this.stored.set(n, entry)
    if (known?.versionsStored) {
      for (let id = 0; id < history.size; id++) this.storedVersions[id] = history.version(id)
    }
  }

  get nextNodeId(): number {
    return this.nextId
  }

  /** O(V) to find changed versions, plus O(new nodes). */
  collect(): SaveBatch {
    const h = this.history
    const fresh = new Map<Node, { id: number; hash: number }>()
    let next = this.nextId
    const nodes: NodeRecord[] = []
    const save = (n: Node): { id: number; hash: number } => {
      const known = this.stored.get(n) ?? fresh.get(n)
      if (known) return known
      // Children first, so a record never points at a node stored later.
      let rec: NodeRecord
      if (n.kind === 'leaf') {
        rec = { id: 0, birth: n.birth, hash: leafHash(n.birth, n.text, n.runs), text: n.text, runs: [...n.runs] }
      } else {
        const l = save(n.left)
        const r = save(n.right)
        rec = { id: 0, birth: n.birth, hash: branchHash(n.birth, l.hash, r.hash), left: l.id, right: r.id }
      }
      rec.id = next++
      const entry = { id: rec.id, hash: rec.hash }
      fresh.set(n, entry)
      nodes.push(rec)
      return entry
    }
    const versions: VersionRecord[] = []
    const changed: Version[] = []
    for (let id = 0; id < h.size; id++) {
      const v = h.version(id)
      if (this.storedVersions[id] === v) continue
      changed.push(v)
      versions.push(versionRecord(v, v.rope.root ? save(v.rope.root) : null))
    }
    const batch: SaveBatch = { nodes, versions, head: h.head.id, nextNodeId: next, lineNames: [...h.lineNames] }
    this.pending.set(batch, { nodes: fresh, versions: changed })
    return batch
  }

  /** Call once the batch is safely stored. */
  confirm(batch: SaveBatch): void {
    const p = this.pending.get(batch)
    if (!p) throw new RangeError('unknown batch')
    for (const [n, entry] of p.nodes) this.stored.set(n, entry)
    for (const v of p.versions) this.storedVersions[v.id] = v
    this.nextId = Math.max(this.nextId, batch.nextNodeId)
    this.pending.delete(batch)
  }

  /** Node ids reachable from any version: what pruning must keep. */
  liveNodeIds(): Set<number> {
    return new Set(this.liveNodes().keys())
  }

  /**
   * Everything already stored, under its stored ids and with children before parents, so
   * another thread can rebuild this history piece by piece (see HistoryAssembler).
   */
  snapshot(): SaveBatch {
    const nodes: NodeRecord[] = []
    for (const [id, n] of [...this.liveNodes()].sort((a, b) => a[0] - b[0])) {
      const { hash } = this.stored.get(n)!
      nodes.push(n.kind === 'leaf'
        ? { id, birth: n.birth, hash, text: n.text, runs: [...n.runs] }
        : { id, birth: n.birth, hash, left: this.stored.get(n.left)!.id, right: this.stored.get(n.right)!.id })
    }
    const versions = this.storedVersions.map((v) => versionRecord(v!, v!.rope.root && this.stored.get(v!.rope.root)!))
    return { nodes, versions, head: this.history.head.id, nextNodeId: this.nextId, lineNames: [...this.history.lineNames] }
  }

  private liveNodes(): Map<number, Node> {
    const live = new Map<number, Node>()
    const visit = (n: Node | null) => {
      if (!n) return
      const id = this.stored.get(n)?.id
      if (id === undefined || live.has(id)) return
      live.set(id, n)
      if (n.kind === 'branch') {
        visit(n.left)
        visit(n.right)
      }
    }
    for (let id = 0; id < this.history.size; id++) visit(this.history.version(id).rope.root)
    return live
  }
}

// ---------------------------------------------------------------- loading

export const isInt = (x: unknown, min = 0): x is number => Number.isInteger(x) && (x as number) >= min
/** A moment that a calendar has. */
export const isTime = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) <= 8.64e15
export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

class Bad extends Error {}

/** Builds nodes on demand, checking each one once and sharing it between versions. */
class NodeBuilder {
  private readonly records = new Map<number, Record<string, unknown>>()
  private readonly maxLeaf: number
  readonly built = new Map<number, Node>()
  readonly hashes = new Map<number, number>()
  /** Highest version stamp anywhere in a node's subtree (birth or origin). */
  private readonly newest = new Map<number, number>()
  private readonly visiting = new Set<number>()
  maxId = -1

  constructor(raw: readonly unknown[], maxLeaf: number) {
    this.maxLeaf = maxLeaf
    for (const r of raw) {
      if (isObj(r) && isInt(r.id) && !this.records.has(r.id)) {
        this.records.set(r.id, r)
        this.maxId = Math.max(this.maxId, r.id)
      }
    }
  }

  build(id: unknown): { node: Node; newest: number; hash: number } {
    if (!isInt(id)) throw new Bad(`node id ${String(id)} is invalid`)
    const done = this.built.get(id)
    if (done) return { node: done, newest: this.newest.get(id)!, hash: this.hashes.get(id)! }
    if (this.visiting.has(id)) throw new Bad(`node ${id} contains itself`)
    const r = this.records.get(id)
    if (!r) throw new Bad(`node ${id} is missing`)
    if (!isInt(r.birth)) throw new Bad(`node ${id} has an invalid stamp`)
    this.visiting.add(id)
    try {
      let node: Node
      let hash: number
      let newest = r.birth
      if ('text' in r || 'runs' in r) {
        const { text, runs } = r
        if (typeof text !== 'string' || text.length === 0 || text.length > this.maxLeaf) throw new Bad(`leaf ${id} has invalid text`)
        if (!Array.isArray(runs) || runs.length === 0 || runs.length % 2 !== 0) throw new Bad(`leaf ${id} has invalid origins`)
        let total = 0
        for (let i = 0; i < runs.length; i += 2) {
          if (!isInt(runs[i]) || !isInt(runs[i + 1], 1)) throw new Bad(`leaf ${id} has invalid origins`)
          newest = Math.max(newest, runs[i])
          total += runs[i + 1]
        }
        if (total !== text.length) throw new Bad(`leaf ${id}'s origins do not cover its text`)
        node = leafNode(text, runs.slice(), r.birth)
        hash = leafHash(r.birth, text, runs)
      } else {
        const left = this.build(r.left)
        const right = this.build(r.right)
        if (Math.abs(left.node.height - right.node.height) > 1) throw new Bad(`node ${id} is unbalanced`)
        newest = Math.max(newest, left.newest, right.newest)
        node = branchNode(left.node, right.node, r.birth)
        hash = branchHash(r.birth, left.hash, right.hash)
      }
      if (r.hash !== hash) throw new Bad(`node ${id} fails its integrity check`)
      this.built.set(id, node)
      this.newest.set(id, newest)
      this.hashes.set(id, hash)
      return { node, newest, hash }
    } finally {
      this.visiting.delete(id)
    }
  }
}

function readVersion(raw: unknown, id: number, nodes: NodeBuilder, maxLeaf: number): Omit<Version, 'depth' | 'sealed'> {
  if (!isObj(raw) || raw.id !== id) throw new Bad(`version ${id} is unreadable`)
  const { parents, createdAt, updatedAt, label, summary, root, rootHash } = raw
  if (!Array.isArray(parents) || parents.length !== (id === 0 ? 0 : parents.length) || (id > 0 && parents.length === 0) || parents.length > 2) {
    throw new Bad(`version ${id} has invalid parents`)
  }
  for (const p of parents) if (!isInt(p) || p >= id) throw new Bad(`version ${id} has invalid parents`)
  if (!isTime(createdAt) || !isTime(updatedAt)) throw new Bad(`version ${id} has invalid times`)
  if (label !== undefined && (typeof label !== 'string' || !label.trim())) throw new Bad(`version ${id} has an invalid label`)
  let rope: Rope
  if (root === null) {
    if (rootHash !== 0) throw new Bad(`version ${id} fails its integrity check`)
    rope = Rope.fromRoot(null, maxLeaf)
  } else {
    const built = nodes.build(root)
    if (built.hash !== rootHash) throw new Bad(`version ${id} fails its integrity check`)
    if (built.newest > id) throw new Bad(`version ${id} contains text stamped by a later version`)
    rope = Rope.fromRoot(built.node, maxLeaf)
  }
  const s = isObj(summary) ? summary : {}
  const num = (x: unknown) => (isInt(x) ? x : 0)
  const out: Omit<Version, 'depth' | 'sealed'> = {
    id, rope, parents: [...parents] as number[], createdAt, updatedAt,
    summary: { inserted: num(s.inserted), deleted: num(s.deleted), edits: num(s.edits), from: num(s.from), preview: typeof s.preview === 'string' ? s.preview : '' },
  }
  return label === undefined ? out : { ...out, label: label as string }
}

/**
 * The current text straight from the records, unchecked, so it can be shown while the full
 * validation runs. Null if it cannot be read.
 */
export function headText({ nodes, versions, head }: Pick<LoadInput, 'nodes' | 'versions' | 'head'>): string | null {
  const version = versions.find((v) => isObj(v) && v.id === head) as Record<string, unknown> | undefined
  if (!version) return null
  if (version.root === null) return ''
  const byId = new Map<unknown, Record<string, unknown>>(nodes.filter(isObj).map((n) => [n.id, n] as const))
  const parts: string[] = []
  const todo: unknown[] = [version.root]
  // A tree uses each node once here, so needing more steps than nodes means a loop.
  for (let steps = 0; todo.length > 0; steps++) {
    const n = byId.get(todo.pop())
    if (!n || steps > byId.size * 2) return null
    if (typeof n.text === 'string') parts.push(n.text)
    else todo.push(n.right, n.left)
  }
  return parts.join('')
}

/** Names are only labels, so a bad one is skipped instead of making the document unreadable. */
export function restoreLineNames(h: Pick<History, 'lines' | 'nameLine'>, raw: unknown): void {
  if (!Array.isArray(raw)) return
  const lines = new Set(h.lines())
  for (const entry of raw) {
    if (Array.isArray(entry) && lines.has(entry[0]) && typeof entry[1] === 'string') h.nameLine(entry[0], entry[1])
  }
}

/**
 * Rebuilds a history from records in any order. Keeps the longest valid run of versions
 * from 0; throws CorruptDocumentError only if version 0 itself is unusable.
 */
export function loadHistory(input: LoadInput): { history: History; writer: HistoryWriter; report: LoadReport } {
  const { maxLeaf } = input
  if (!isInt(maxLeaf, 2)) throw new CorruptDocumentError('invalid leaf size')
  const nodes = new NodeBuilder(input.nodes, maxLeaf)
  const byId = new Map<number, unknown>()
  for (const v of input.versions) if (isObj(v) && isInt(v.id) && !byId.has(v.id)) byId.set(v.id, v)
  const stored = input.versions.length
  const kept: Omit<Version, 'depth' | 'sealed'>[] = []
  let problem: string | null = null
  for (let id = 0; byId.has(id) || id < stored; id++) {
    try {
      if (!byId.has(id)) throw new Bad(`version ${id} is missing`)
      kept.push(readVersion(byId.get(id), id, nodes, maxLeaf))
    } catch (e) {
      if (!(e instanceof Bad)) throw e
      problem = id === 0 || e.message.startsWith(`version ${id}`) ? e.message : `version ${id}: ${e.message}`
      break
    }
  }
  if (kept.length === 0) throw new CorruptDocumentError(problem ?? 'the document has no versions')
  const head = isInt(input.head) && input.head < kept.length ? input.head : kept.length - 1
  const history = History.restore(kept, head, { maxLeaf })
  restoreLineNames(history, input.lineNames)
  const known = new Map<Node, { id: number; hash: number }>()
  for (const [id, n] of nodes.built) known.set(n, { id, hash: nodes.hashes.get(id)! })
  // Versions after a damaged one are still in storage; new versions will overwrite them.
  const writer = new HistoryWriter(history, { nodes: known, nextNodeId: Math.max(isInt(input.nextNodeId) ? input.nextNodeId : 0, nodes.maxId + 1), versionsStored: true })
  return { history, writer, report: { kept: kept.length, dropped: Math.max(0, stored - kept.length), problem } }
}

// ---------------------------------------------------------------- files

const FORMAT = 'rootline-history'

/** The whole history as one JSON document. */
export function exportHistory(h: History, title: string): string {
  const b = new HistoryWriter(h).collect()
  return JSON.stringify({ format: FORMAT, formatVersion: 1, title, maxLeaf: h.maxLeaf, head: b.head, lineNames: b.lineNames, nodes: b.nodes, versions: b.versions })
}

export function importHistory(json: string) {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new CorruptDocumentError('the file is not valid JSON')
  }
  if (!isObj(data) || data.format !== FORMAT || data.formatVersion !== 1) throw new CorruptDocumentError('not a Rootline history file')
  const { nodes, versions, head, maxLeaf, title, lineNames } = data
  if (!Array.isArray(nodes) || !Array.isArray(versions)) throw new CorruptDocumentError('the file has no history')
  const loaded = loadHistory({ nodes, versions, head: isInt(head) ? head : 0, maxLeaf: maxLeaf as number, lineNames })
  return { ...loaded, title: typeof title === 'string' ? title : 'Imported document' }
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream))
  return new Uint8Array(await out.arrayBuffer())
}

export const gzip = (text: string) => pipe(new TextEncoder().encode(text), new CompressionStream('gzip'))
export const gunzip = async (bytes: Uint8Array) => new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')))
