/** What the start page says about its sample. facts.test.ts compares every bit of it with the sample itself. */
export const SAMPLE_ENDS = '11:20'

/** The project at three moments: each file, and how many lines it had. Null: not created yet. */
export const MOMENTS = [
  { entry: 1, at: '09:20', files: [['README.md', null], ['src/index.js', 7], ['src/queue.js', 11]] },
  { entry: 5, at: '10:18', files: [['README.md', 3], ['src/index.js', 7], ['src/queue.js', 16]] },
  { entry: 11, at: '11:15', live: true, files: [['README.md', 3], ['src/index.js', 10], ['src/queue.js', 13]] },
] as const satisfies readonly { entry: number; at: string; live?: boolean; files: readonly (readonly [path: string, lines: number | null])[] }[]

/** When a method came, and when it was deleted. */
export const LOST = { text: 'get size()', file: 'src/queue.js', came: '09:31', went: '10:55', lines: ['  get size() {', '    return this.#items.length', '  }'] } as const

/** The branch of the sample. */
export const FORK = { from: '10:05', name: 'heap', steps: ['10:27', '10:36'] } as const

/** The file that the live editor opens with, shown until it is there. */
export const FIRST_FILE = {
  path: 'src/index.js',
  lines: ["import { Queue } from './queue.js'", '', 'const jobs = new Queue()', "jobs.push('resize')", "jobs.push('upload', 5)", '', 'let job', 'while ((job = jobs.next())) {', '  console.log(job)', '}'],
} as const
