/** Every number shown on the start page. A test finds each one in docs/BENCHMARKS.md. */
export interface Measured {
  value: string
  what: string
  /** Further figures used in `what`, as the benchmarks write them. */
  facts: string[]
  /** The section of BENCHMARKS.md it comes from. */
  source: string
}

export const NUMBERS: Measured[] = [
  {
    value: '32.0 MB', what: 'in Chrome to store 7,600 versions of a 1 MB file. Full copies would take 7.6 GB (calculated).',
    facts: ['7,600 versions', '1 MB document', '7.6 GB'], source: 'Phase 6: beside simpler methods',
  },
  {
    value: '0.5–0.6 µs', what: 'to switch a 1 MB file to any of its 15,377 versions, before drawing the text.',
    facts: ['15,377 versions', '1 MB document'], source: 'Phase 2: version history',
  },
  {
    value: '39–57 ms', what: 'to search 7,652 versions of a 1 MB file for a phrase.',
    facts: ['7,652 versions', '1 MB document', '`quick brown`'], source: 'Phase 3: diff, search, merge and blame',
  },
]

export interface Table { title: string; note: string; source: string; rows: [what: string, value: string][] }

/** The tables of the benchmarks page, checked in the same way. */
export const TABLES: Table[] = [
  {
    title: 'A project of 100 files', source: 'TTE stage 2: a project of many files',
    note: '100 files of about 9 KB, 60,000 simulated keystrokes, 19,766 steps. The engine alone, in Node; the screen comes on top.',
    rows: [
      ['One key', '0.002 to 0.006 ms'],
      ['One step of a drag, for all files', '0.03 to 0.07 ms'],
      ['The slowest of 4,000 steps', '2.1 to 7.8 ms'],
      ['Memory for each step, for all files', '2.9 KB'],
    ],
  },
  {
    title: 'The same on screen', source: 'TTE stage 5: on screen',
    note: 'In Chrome, with 100 files and 15,317 steps. At 60 frames a second, a frame lasts 16.7 ms.',
    rows: [
      ['Opening the project', '1.4 to 1.5 s'],
      ['One moment of a drag, from frame to frame', '16.7 ms'],
      ['The slowest 5% of them', '25.1 to 25.4 ms'],
    ],
  },
  {
    title: 'Keeping every version', source: 'Phase 6: beside simpler methods',
    note: 'One 1 MB file with 7,600 versions, in Chrome.',
    rows: [
      ['Space used for all versions', '32.0 MB'],
      ['Full copies of every version (calculated)', '7.6 GB'],
      ['Whole history as a compressed file', '2.8 MB'],
      ['Saving after a typed word', '1.4–1.6 ms'],
    ],
  },
  {
    title: 'Travelling', source: 'Phase 2: version history',
    note: 'One 1 MB file with 15,377 versions on 27 branches.',
    rows: [
      ['Engine work for one key press', '3.7–5.7 µs'],
      ['Switching to any version', '0.5–0.6 µs'],
      ['Reading a whole version as text', '1.1–1.2 ms'],
      ['Finding the common ancestor of two versions', '2.2–3.3 µs'],
    ],
  },
  {
    title: 'Comparing and searching', source: 'Phase 3: diff, search, merge and blame',
    note: 'One 1 MB file with 7,652 versions. The second figure of each pair is the simpler method on the same data.',
    rows: [
      ['Comparing neighbouring versions', '0.10–0.14 ms'],
      ['The same with Myers’ algorithm on the full texts', '1.9–3.1 ms'],
      ['Searching every version for a phrase', '39–57 ms'],
      ['Scanning each version in full', '11.8–13.5 s'],
      ['Planning a merge of two branches', '9 ms'],
    ],
  },
]
