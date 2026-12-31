/** Moving through a project's history by points, by single steps, or by playing it. */
import { groupSteps, type Project, type StepGroup } from '@rootline/core'
import { marksOf } from '../editor/marks.ts'

const STEP = 90
const POINT = 420
const LONGEST = 60_000

export class Steps {
  readonly project: Project
  readonly groups: readonly StepGroup[]
  private readonly index: Int32Array
  private readonly counted = new Map<StepGroup, { plus: number; minus: number }>()

  constructor(project: Project) {
    this.project = project
    this.groups = groupSteps(project)
    this.index = new Int32Array(project.size)
    this.groups.forEach((g, i) => {
      for (let id: number | null = g.last, n = 0; id !== null && n < g.steps; n++, id = project.parent(id)) this.index[id] = i
    })
  }

  /** The point an entry belongs to. For one made since, the newest point. */
  of(id: number): StepGroup {
    return this.groups[id < this.index.length ? this.index[id]! : this.groups.length - 1]!
  }

  /** The entry before an entry's point: what its changes are measured against. */
  since(id: number): number | null {
    return this.project.parent(this.of(id).first)
  }

  /** The points from `tip` back to the start, newest first. */
  chain(tip: number): StepGroup[] {
    const out: StepGroup[] = []
    for (let id: number | null = tip; id !== null; id = this.since(id)) out.push(this.of(id))
    return out
  }

  /** The next entry towards where work goes on, or else along the same line. */
  private after(id: number): number | null {
    const p = this.project
    const { head } = p
    if (id !== head.id && p.isAncestor(id, head.id)) return p.ancestorAt(head.id, p.version(id).depth + 1)
    if (id === head.id) return null
    return p.children(id).find((c) => p.parent(c) === id && p.lineOf(c) === p.lineOf(id)) ?? null
  }

  private touches(g: StepGroup, file: number): boolean {
    return g.kind === 'edit' ? g.file === file : this.project.version(g.last).changes.some((c) => c.file === file)
  }

  /** One point back or forward, or one single step. With `file`, only points that changed it. Null at the end. */
  go(id: number, by: 1 | -1, { single = false, file = null as number | null } = {}): number | null {
    if (single) return by < 0 ? this.project.parent(id) : this.after(id)
    const step = (from: number): number | null => {
      if (by < 0) return this.since(from)
      const g = this.of(from)
      const next = from === g.last ? this.after(from) : from
      if (next === null) return null
      const { last } = this.of(next)
      const head = this.project.head.id
      // Work can go on from the middle of a point, after an undo.
      return this.of(head) === this.of(next) && head < last && from < head ? head : last
    }
    let at = step(id)
    while (at !== null && file !== null && !this.touches(this.of(at), file)) at = step(at)
    return at
  }

  /** The entries to show one after another, and how long to wait before each, in milliseconds. */
  route(id: number, by: 1 | -1): { id: number; wait: number }[] {
    const ids: number[] = []
    for (let at = this.go(id, by, { single: true }); at !== null; at = this.go(at, by, { single: true })) ids.push(at)
    const all = ids.map((x) => ({ id: x, wait: x === this.of(x).last ? POINT : STEP }))
    const total = all.reduce((ms, r) => ms + r.wait, 0)
    if (total <= LONGEST) return all
    const stride = Math.ceil(total / LONGEST)
    return all.filter((_, i) => i % stride === stride - 1 || i === all.length - 1)
  }

  /** What `lines` would say, if it has been asked before. */
  known(g: StepGroup): { plus: number; minus: number } | undefined {
    return this.counted.get(g)
  }

  /** Lines added and removed by a point, in all files. Worked out once, when asked. */
  lines(g: StepGroup): { plus: number; minus: number } {
    const known = this.counted.get(g)
    if (known) return known
    const since = this.project.parent(g.first)
    const out = { plus: 0, minus: 0 }
    if (since !== null) {
      for (const { file } of this.project.compare(since, g.last)) {
        const { plus, minus } = marksOf(this.project, file, since, g.last)
        out.plus += plus
        out.minus += minus
      }
    } else for (const { file } of this.project.files(g.last)) out.plus += this.project.text(file, g.last).replace(/\n$/, '').split('\n').length
    this.counted.set(g, out)
    return out
  }
}
