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
    value: '12.6 MB', what: 'to store 7,619 versions of a 1 MB document. Full copies would take 7,619 MB (calculated).',
    facts: ['7,619 versions', '1 MB document', '7,619 MB'], source: 'Phase 4: saving and loading',
  },
  {
    value: '0.5–0.6 µs', what: 'to switch a 1 MB document to any of its 15,377 versions, before drawing the text.',
    facts: ['15,377 versions', '1 MB document'], source: 'Phase 2: version history',
  },
  {
    value: '39–57 ms', what: 'to search 7,652 versions of a 1 MB document for a phrase.',
    facts: ['7,652 versions', '1 MB document', '`quick brown`'], source: 'Phase 3: diff, search, merge and blame',
  },
]

export interface Table { title: string; note: string; source: string; rows: [what: string, value: string][] }

/** The tables of the benchmarks page, checked in the same way. */
export const TABLES: Table[] = [
  {
    title: 'Keeping every version', source: 'Phase 4: saving and loading',
    note: 'A 1 MB document with 7,619 versions, written by a simulated writer.',
    rows: [
      ['Stored size of all versions', '12.6 MB'],
      ['Full copies of every version (calculated)', '7,619 MB'],
      ['Whole history as a compressed file', '2.3 MB'],
      ['Preparing an autosave after 10 key presses', '0.32–0.39 ms'],
    ],
  },
  {
    title: 'Travelling', source: 'Phase 2: version history',
    note: 'A 1 MB document with 15,377 versions on 27 branches.',
    rows: [
      ['Engine work for one key press', '3.7–5.7 µs'],
      ['Switching to any version', '0.5–0.6 µs'],
      ['Reading a whole version as text', '1.1–1.2 ms'],
      ['Finding the common ancestor of two versions', '2.2–3.3 µs'],
    ],
  },
  {
    title: 'Comparing and searching', source: 'Phase 3: diff, search, merge and blame',
    note: 'A 1 MB document with 7,652 versions. The second figure of each pair is the simpler method on the same data.',
    rows: [
      ['Comparing neighbouring versions', '0.10–0.14 ms'],
      ['The same with Myers’ algorithm on the full texts', '1.9–3.1 ms'],
      ['Searching every version for a phrase', '39–57 ms'],
      ['Scanning each version in full', '11.8–13.5 s'],
      ['Planning a merge of two branches', '9 ms'],
    ],
  },
  {
    title: 'In the browser', source: 'Phase 5, part 2: compare, search, word ages and merge in a real browser',
    note: 'Longest single task on the page, in Chrome, with a 1 MB document and 7,600 versions. At 60 frames a second, a frame lasts 16.7 ms.',
    rows: [
      ['Typing, with word ages on', '7.0–13.6 ms'],
      ['Dragging through history, with word ages on', '5.8–8.1 ms'],
      ['A first search of all versions', '4.3–5.1 ms'],
      ['Jumping between distant versions', '59.4–72.8 ms'],
      ['Until the text of the document can be read', '3.1–4.2 s'],
    ],
  },
]
