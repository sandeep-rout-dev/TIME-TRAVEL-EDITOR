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
