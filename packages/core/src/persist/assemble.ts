/**
 * Builds a History from records that arrive in pieces.
 *
 * The storage worker reads and fully validates a document (`loadHistory`), then sends its
 * records to the page a few at a time. The page must not repeat the validation, because that
 * is the slow part, so records are trusted here: only what would crash later is checked.
 */
import { History, type Version } from '../history.ts'
import { branchNode, leafNode, type Node, Rope } from '../rope.ts'
import { HistoryWriter, restoreLineNames, type NodeRecord, type VersionRecord } from './codec.ts'

export class HistoryAssembler {
  private readonly nodes = new Map<number, Node>()
  private readonly known = new Map<Node, { id: number; hash: number }>()
  private readonly versions: Omit<Version, 'depth' | 'sealed'>[] = []
  private readonly maxLeaf: number

  constructor(maxLeaf: number) {
    this.maxLeaf = maxLeaf
  }

  /** Children must come before their parents, as `HistoryWriter` writes them. */
  addNodes(records: readonly NodeRecord[]): void {
    for (const r of records) {
      const node = r.text !== undefined && r.runs
        ? leafNode(r.text, r.runs, r.birth)
        : branchNode(this.node(r.left), this.node(r.right), r.birth)
      this.nodes.set(r.id, node)
      this.known.set(node, { id: r.id, hash: r.hash })
    }
  }

  /** In id order. A version sent again replaces the earlier one. */
  putVersions(records: readonly VersionRecord[]): void {
    for (const { root, rootHash: _, ...r } of records) {
      if (r.id > this.versions.length) throw new RangeError(`version ${this.versions.length} is missing`)
      this.versions[r.id] = { ...r, rope: Rope.fromRoot(root === null ? null : this.node(root), this.maxLeaf) }
    }
  }

  /** The finished history, and a writer that knows everything is already stored. */
  finish(head: number, nextNodeId: number, lineNames: readonly [number, string][] = []): { history: History; writer: HistoryWriter } {
    if (!this.versions[head]) throw new RangeError('the document has no versions')
    const history = History.restore(this.versions, head, { maxLeaf: this.maxLeaf })
    restoreLineNames(history, lineNames)
    return { history, writer: new HistoryWriter(history, { nodes: this.known, nextNodeId, versionsStored: true }) }
  }

  private node(id: number | undefined): Node {
    const n = id === undefined ? undefined : this.nodes.get(id)
    if (!n) throw new RangeError(`node ${id} is missing`)
    return n
  }
}
