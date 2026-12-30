/** The project a new visitor finds: a small job queue, recorded step by step, with a second idea on a branch. */
import { Project } from '@rootline/core'

export const SAMPLE_TITLE = 'job-queue'
const QUEUE = 'src/queue.js'
const INDEX = 'src/index.js'

type Step = { at: string } & ({ create: string; text: string } | { file: string; swap: [from: string, to: string][] })

const FIRST = `export class Queue {
  #items = []

  push(item) {
    this.#items.push(item)
  }

  next() {
    return this.#items.shift()
  }
}
`
const COUNT = '  get size() {\n    return this.#items.length\n  }\n\n'
const PUSH = '    this.#items.push({ item, priority })\n'
const SORT = `${PUSH}    this.#items.sort((a, b) => b.priority - a.priority)`

const BEFORE: Step[] = [
  { at: '09:20', create: INDEX, text: `import { Queue } from './queue.js'\n\nconst jobs = new Queue()\njobs.push('resize')\njobs.push('upload')\n\nconsole.log(jobs.next())\n` },
  { at: '09:31', file: QUEUE, swap: [['  next() {', `${COUNT}  next() {`]] },
  { at: '09:52', file: QUEUE, swap: [['  push(item) {\n    this.#items.push(item)', `  push(item, priority = 0) {\n${SORT}`], ['.shift()', '.shift().item']] },
  { at: '10:05', file: INDEX, swap: [["push('upload')", "push('upload', 5)"]] },
]
const HEAP: Step[] = [
  { at: '10:27', file: QUEUE, swap: [[SORT, `${PUSH}    this.#up(this.#items.length - 1)`], ['  get size() {', '  #up(i) {\n    const parent = (i - 1) >> 1\n    if (i === 0 || this.#before(parent, i)) return\n    this.#swap(i, parent)\n    this.#up(parent)\n  }\n\n  get size() {']] },
  { at: '10:36', file: QUEUE, swap: [['  #up(i) {', '  #before(a, b) {\n    return this.#items[a].priority >= this.#items[b].priority\n  }\n\n  #swap(a, b) {\n    const kept = this.#items[a]\n    this.#items[a] = this.#items[b]\n    this.#items[b] = kept\n  }\n\n  #up(i) {']] },
]
const AFTER: Step[] = [
  { at: '10:44', file: QUEUE, swap: [['.shift().item', '.shift()?.item']] },
  { at: '10:55', file: QUEUE, swap: [[COUNT, '']] },
  { at: '11:06', file: INDEX, swap: [['console.log(jobs.next())', 'let job\nwhile ((job = jobs.next())) {\n  console.log(job)\n}']] },
  { at: '11:15', file: QUEUE, swap: [['export class Queue {', '/** Highest priority first. Equal priorities keep their order. */\nexport class Queue {']] },
]

export function buildSample(now = Date.now()): Project {
  const minutes = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3))
  let clock = '09:12'
  const p = new Project([[QUEUE, FIRST]], { now: () => now - (minutes('11:20') - minutes(clock)) * 60_000 })
  const play = (steps: Step[]) => {
    for (const s of steps) {
      clock = s.at
      if ('create' in s) {
        p.create(s.create, s.text)
        continue
      }
      const file = p.find(s.file)!
      const text = p.text(file)
      p.edit(file, s.swap.map(([from, to]) => ({ from: text.indexOf(from), to: text.indexOf(from) + from.length, text: to })))
      p.seal()
    }
    return p.head.id
  }
  const shared = play(BEFORE)
  play([{ at: '10:18', create: 'README.md', text: '# Job queue\n\nJobs with a higher priority run first.\n' }])
  const main = p.head.id
  p.checkout(shared)
  p.nameLine(p.lineOf(play(HEAP)), 'heap')
  p.checkout(main)
  play(AFTER)
  p.nameLine(0, 'main')
  p.bookmark(2, 'In order')
  p.bookmark(8, 'Before clean-up')
  return p
}
