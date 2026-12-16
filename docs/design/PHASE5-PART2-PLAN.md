# Phase 5, part 2: time features plan

**Goal:** compare any two versions, search through time, see how old each word is, and merge branches, all from the editor and the line map.

**Architecture:** everything reads the live `History` on the page. Two new functions in the engine (a search that runs in slices, and a merge preview) keep the interface free of history logic. Compare, search and merge are three modes of the editor page, one open at a time; word ageing is a switch that works alongside them. The line map stays in place in every mode and is how versions are picked.

**Stack:** as in part 1. No new dependency.

**Design:** [PHASE5.md](PHASE5.md), sections 3 (Time features), 4 and 8.

## Two things found while preparing

Measured on the 1 MB, 7,601-version document (Node, one run, not for publishing):

| Task | Time |
|---|---:|
| Search of every version | 45–97 ms, never more than 0.3 ms for one version |
| Compare two random versions, by word, worst of 200 | 27 ms |
| Merge plan, worst of 380 pairs of branches | 35 ms |
| Ages of 6,000 characters, worst of 500 | 0.2 ms |

**1. Search can run on the page (a change to the approved design).** The design gave the worker a second copy of the history for searching. With steps this small the page can search in slices of 4 ms between frames. That saves the memory of a second copy, includes writing that has not been saved yet, and leaves nothing to keep in step. The worker keeps storage, import and export.

**2. The engine's diff needs a fix first.** Merging *Shorter ending* into *Main* in our own sample reports a conflict in which Main has lost Mara's sentence, although it is there. *Keep both* then writes that sentence twice.

- Cause: an insertion can often sit in two places with the same result (before or after a full stop). The two halves of a cross-branch diff chose differently, so they were not recognised as the same place and the shared text was never compared.
- Extent: in 2,692 random comparisons every result was correct, but 404 marked more text as changed than needed. Joining neighbouring regions from different sides, tried on a scratch copy, brings that to 76.

## Screens

```
Compare                                          Search time
┌─────────────────────────────────────────────┐  ┌──────────────────────────┬──────────────────┐
│ A Version 4, Main  ⇄  B Version 12, Main    │  │ the text, with every     │ [ barefoot    ] ✕│
│ Side by side|Inline  Words|Letters  ↑ 2/5 ↓ ✕│  │ match marked             │ In 3 of 13 versions
├──────────────────────┬──────────────────────┤  │                          │ ● Appeared   v10 │
│ The tide came in     │ The tide came in     │  │                          │ ○ Disappeared v12│
│ ~slowly~.            │ _without a sound_.   │  │                          │                  │
│ ───── 12 unchanged paragraphs, show ─────── │  │                          │                  │
├──────────────────────┴──────────────────────┤  ├──────────────────────────┴──────────────────┤
│ the line map, with stops A and B marked     │  │ the line map, with matching stops lit       │
└─────────────────────────────────────────────┘  └─────────────────────────────────────────────┘

Merge                                            Word ageing
┌─────────────────────────────────────────────┐  ┌─────────────────────────────────────────────┐
│ Merge [Shorter ending ▾] into Main          │  │ text: newest words in their branch's colour,│
│ Conflict 1 of 1                        ↑  ↓ │  │ older words in normal ink                   │
├─────────────────────────────────────────────┤  │                                             │
│ … loose.                                    │  │ ┌─────────────────────────────────────────┐ │
│ ┃ Main            “You always do that,” …   │  │ │ “barefoot” Version 10, 09:57,           │ │
│ ┃ Shorter ending  We went home barefoot.    │  │ │ Shorter ending               Go to it   │ │
│ ┃ [Keep Main] [Keep Shorter ending]         │  │ └─────────────────────────────────────────┘ │
│ ┃ [Keep both] [Write my own]                │  ├─────────────────────────────────────────────┤
├─────────────────────────────────────────────┤  │ the line map, with that stop marked         │
│ Nothing is saved yet.      Cancel  [Merge]  │  └─────────────────────────────────────────────┘
└─────────────────────────────────────────────┘
```

## Rules for every task

- All rules from part 1 still hold: test first, design tokens only, 4.5:1 for text and 3:1 for controls and lines in both themes, scrubbing never animated, no history or diff library, plain commit messages.
- Colour is never the only cue: removed text is struck through, added text underlined, marked stops change shape.
- Compare, search and word ageing never change the document. They also work when it is read-only.
- `npm test` and `npm run typecheck` pass before every commit.

## Easy to miss

1. **Typing while a search is open:** the results must include the new writing, and typing must stay under 16 ms. Task 2 and 6.
2. **A paragraph of 100,000 characters with one changed word:** compare must show the change, not the whole paragraph. Task 3.
3. **A phrase that appears and disappears thousands of times:** the list must stay quick. Task 6.
4. **Leaving a merge half way** (Esc, the browser's Back, another mode): nothing is written to the history, and a half-finished merge asks first when it can. Task 8.
5. **Merging at an old version:** it starts a new branch, and the screen must say so before Finish. Task 8.

## Files

```
packages/core/src/
  diff.ts             agree on where an insertion goes; join neighbouring regions
  search.ts           TimeSearch, findAll
  merge.ts            mergePieces
apps/web/src/
  features/compare.ts       rows to show, as plain functions    features/Compare.tsx
  features/search.ts        runs a TimeSearch between frames    features/SearchPanel.tsx
  features/Merge.tsx
  editor/marks.ts           CodeMirror extensions: matches, word ages
  map/LineMap.tsx           marks on stops
  pages/EditorPage.tsx      modes
```

---

## Task 1: Diffs that line up

**Files:** modify `packages/core/src/diff.ts`; test `test/phase3.test.ts`, `test/phase3.property.test.ts`, `apps/web/src/features/sample.test.ts`.

**Produces:** no new functions. `diff`, `regions` and `planMerge` keep their signatures.

- [ ] **Write failing tests**

```ts
test('the same insertion is placed after the full stop by both branches', () => {
  const h = new History('It was slow. We waited.')
  h.replace(7, 11, 'late'); const a = h.insert(h.head.rope.length, ' Mara laughed.').id
  h.checkout(0); h.replace(0, 2, 'All'); const b = h.insert(h.head.rope.length, ' The boats turned.').id
  expect(planMerge(h, a, b).conflicts).toMatchObject([{ base: '', ours: ' Mara laughed.', theirs: ' The boats turned.' }])
})
test('merging the sample\'s other ending does not touch the sentence both share', () => {
  const h = buildSample(0)
  const { conflicts } = planMerge(h, 12, 10)
  expect(conflicts).toHaveLength(1)
  expect(conflicts[0]).toMatchObject({ base: '', theirs: '\n\nWe went home barefoot.' })
})
```

Properties: for random sentence edits, branches and merges, `applyChanges` still rebuilds the second text, and `diff` marks at most 5% more words than the shortest possible script (found with a plain LCS table in the test); two versions that each append different text to the same version always conflict.

- [ ] **Run** `npm test -w @rootline/core -- phase3`. Expected: the new tests fail.
- [ ] **Implement.**
  - In `refine`, a hunk that only inserts or only deletes slides as far right as it can: while the token after it equals its own first token. It may continue into the unchanged text after the region, reading at most 64 tokens, and joins a hunk it reaches.
  - In `diff`, neighbouring regions no more than 64 characters apart that come from different sides become one region before refining.
  - If sliding breaks an existing diff test that fixes one of two equal placements, the new placement is the right one; any other failure is a bug.
- [ ] **Run** all tests, and `npm run bench`. Expected: diff times within 1.5 times the recorded ones. Record the new numbers.
- [ ] **Commit** `fix(core): place equal insertions alike, so branches line up in diffs and merges`

## Task 2: Search in slices, matches, merge preview

**Files:** modify `search.ts`, `merge.ts`, `history.ts`, `index.ts`; test `test/search.test.ts`, `test/phase3.property.test.ts`.

**Produces:**

```ts
class TimeSearch {
  constructor(h: History, query: string, options?: { caseSensitive?: boolean })
  readonly counts: readonly number[]        // matches per version searched so far
  readonly events: readonly TimeEvent[]
  /** Searches versions that are new or have changed, until the clock passes `until`. True once up to date. */
  advance(until?: number): boolean
}
timeSearch(h, query, options)               // unchanged; now built on TimeSearch
findAll(text: string, query: string, options?: { caseSensitive?: boolean }): number[]   // offsets in `text`

interface MergePiece {
  kind: 'same' | 'theirs' | 'conflict'
  aFrom: number; aTo: number; bFrom: number; bTo: number
  conflict?: number                          // index into plan.conflicts
  text: string | null                        // null while its conflict is open
}
mergePieces(h: History, plan: MergePlan, resolutions: readonly (Resolution | null)[]): MergePiece[]
```

- [ ] **Write failing tests**

```ts
test('a search stays right while the newest version is still being typed', () => {
  const h = new History('', { now: () => 0 })
  const s = new TimeSearch(h, 'cat')
  for (const c of 'cat') { h.insert(h.head.rope.length, c); s.advance() }
  expect([s.counts, s.events]).toEqual([[0, 1], [{ version: 1, kind: 'appeared', count: 1 }]])
})
test('ignoring case never moves a match', () => {
  expect(findAll('İİ Cat cat', 'CAT', { caseSensitive: false })).toEqual([3, 7])
})
```

Properties: advancing one version at a time between random edits equals `timeSearch` on the finished history; `counts[v]` equals `findAll(h.text(v), q).length`; joining every piece's text equals `h.text(h.merge(...))` for random branches and random resolutions.

- [ ] **Run.** Expected: fails.
- [ ] **Implement.** Remember the rope searched for the newest version; if it has been replaced, search that version again. Case is folded one character at a time, and a character whose lower case has another length keeps its form, so offsets never move. `History.merge` builds its steps from the same function as `mergePieces`, so preview and result cannot differ.
- [ ] **Commit** `feat(core): search in slices and preview a merge`

## Task 3: What compare shows

**Files:** create `apps/web/src/features/compare.ts`; test `compare.test.ts`.

**Produces:**

```ts
type Part = { kind: 'same' | 'del' | 'add'; text: string } | { kind: 'gap'; characters: number; from: number; to: number }
interface Row { left: Part[] | null; right: Part[] | null; change: number | null }   // number of the row's first change
type Block = { kind: 'row'; row: Row } | { kind: 'fold'; paragraphs: number; from: number; to: number }
compareBlocks(h: History, a: number, b: number, by: 'word' | 'char'): { changes: number; blocks: Block[] }
```

`from` and `to` are offsets in version `b`, so opening a fold or a gap reads its text only then.

- [ ] **Write failing tests**
  - Equal versions give no rows and 0 changes.
  - One changed word gives one row with the word as `del` and `add`, one unchanged paragraph on each side, and folds for the rest.
  - An added paragraph has `left: null`; a removed one has `right: null`; splitting a paragraph shows the line break as a change.
  - In a 100,000-character paragraph with one changed word, the row holds under 1,000 characters and two gaps.
  - Property: with folds and gaps opened, the left side spells version `a` and the right side version `b`, exactly.
- [ ] **Implement, commit** `feat(web): work out what a comparison shows`

## Task 4: Modes, and marks on the map

**Files:** modify `map/LineMap.tsx`, `map/layout.ts`, `pages/EditorPage.tsx`, `features/commands.ts`, `ui/tokens.css`; test `layout.test.ts`, `commands.test.ts`, `tokens.test.ts`, `e2e/map.spec.ts`.

**Produces:**

```ts
interface MapMarks { lit?: (version: number) => boolean; tags?: ReadonlyMap<number, string> }   // LineMap prop `marks`
litIn(stop: Stop, lit: (v: number) => boolean): boolean
type Mode = 'write' | 'compare' | 'search' | 'merge'
```

Keys as in the design: compare Alt C, search Ctrl Shift F, word ageing Alt B (on a Mac: Ctrl C, ⌘ Shift F, Ctrl B). Tokens: `--find` (background of a match) and five age steps.

- [ ] **Write failing tests**
  - A grouped stop is lit if any version in it is. Lit stops get a ring and the others fade, so shape and colour both tell.
  - A tag (*A*, *B*) is drawn beside its stop, which is never grouped away.
  - Contrast: ink on `--find`, and every line colour at every age step on both backgrounds, at least 4.5:1.
  - Esc leaves a mode, and focus returns to the text. A palette command that opens a mode puts focus inside it.
- [ ] **Implement.** The header gains *Compare*, *Search time* and *Word ageing* buttons from 1024 px; below that they are in the palette and a menu.
- [ ] **Commit** `feat(web): add modes to the editor and marks to the map`

## Task 5: Compare

**Files:** create `features/Compare.tsx`; test `e2e/compare.spec.ts`.

- Opens with B as the version on screen and A as the latest version if B is an older one, otherwise the nearest earlier bookmark, otherwise the version before. They are then put in the order they were made.
- *A* and *B* are buttons; the chosen one is what the map moves. Dragging updates the comparison as it goes, once per frame.
- Side by side from 768 px, inline below. Words or letters. ⇄ swaps. Previous and next change with a count, also on Alt ↑ and Alt ↓.
- Draws 200 rows at a time as it is scrolled. *No differences* when the texts are equal.

- [ ] **Write failing journeys:** compare across branches in the sample and read the marked words; pick both ends with the map, and with the keyboard only; next and previous move and count; a fold opens; the document and its version count are unchanged afterwards; works in a read-only second tab.
- [ ] **Implement, commit** `feat(web): compare any two versions`

## Task 6: Search through time

**Files:** create `features/search.ts`, `features/SearchPanel.tsx`, `editor/marks.ts`; test `search.test.ts`, `e2e/search.spec.ts`.

**Produces:**

```ts
/** Runs between frames, at most 4 ms at a time. A new query cancels the last one. */
runSearch(h: History, query: string, caseSensitive: boolean, on: (s: TimeSearch, done: boolean) => void): { refresh(): void; stop(): void }
matchMarks(query: string | null, caseSensitive: boolean): Extension      // only what is on screen
placeOfEvent(h: History, e: TimeEvent, query: string, caseSensitive: boolean): { from: number; to: number }
```

- The panel is 320 px beside the text from 1024 px, and a sheet above the map below that. It opens with the selected text, if any is selected on one line.
- *In 3 of 13 versions*, then the list: appeared or disappeared, version, time, line and a few words around it. 100 at a time.
- Choosing an entry goes to that version and scrolls to the phrase. For *disappeared* it scrolls to where the phrase was.

- [ ] **Write failing tests:** the place of an appearance and of a disappearance; a search started and replaced mid-way reports only the new query; journeys for finding a deleted phrase and going to it, matching stops lit on the map, results updating while typing, *Never in this document*, keyboard only.
- [ ] **Implement, commit** `feat(web): search through time`

## Task 7: Word ageing

**Files:** extend `editor/marks.ts`, `features/settings.ts`; test `marks.test.ts`, `e2e/ageing.spec.ts`.

**Produces:**

```ts
ageStep(shown: number, written: number): 1 | 2 | 3 | 4 | 5 | null   // versions ago: 0, 1–3, 4–15, 16–63, 64–255, then plain ink
ageMarks(session: DocSession, link: () => EditorLink, on: (at: { from: number; to: number; version: number } | null) => void): Extension
```

- Only words on screen are coloured, from `History.blame` of that range. The colour is the line that wrote the word, mixed towards ink by step.
- Pointing at a word, or putting the caret in it, fills one fixed strip under the text: the words, version, time, line and *Go to it*. The stop is marked on the map.
- The switch is remembered.

- [ ] **Write failing tests:** the step boundaries; merged words keep the colour of the branch that wrote them; switching on changes neither the text nor its line breaks; a word's strip names the right version after dragging, typing and merging; reachable by keyboard.
- [ ] **Implement, commit** `feat(web): show the age of every word`

## Task 8: Merge

**Files:** create `features/Merge.tsx`; test `merge.test.ts`, `e2e/merge.spec.ts`.

- Opened from the palette, the map's toolbar and the branch menu. Lists every line whose newest version is not already included, newest first. With none, it says why.
- The result is shown throughout with the same folding as compare: what the other branch adds or removes is marked, and conflicts are numbered.
- Each conflict offers *Keep* with the real branch names, *Keep both* and *Write my own* (starts with both texts). A choice can be changed until the end.
- *Merge* is available once every conflict is settled. It makes one version, lands on it and returns to the text. Undo leaves the merge.
- At an old version it says *This starts a new branch from version 4*.
- Cancelling with at least one conflict settled asks first.

- [ ] **Write failing journeys:** a clean merge; the sample's conflict with each of the four choices, checking the exact text; cancelling leaves the version count and the stored document unchanged; the merged version survives a reload with both parents; keyboard only.
- [ ] **Implement, commit** `feat(web): merge branches with a clear view of conflicts`

## Task 9: Prove it

- [ ] **Speed** (`e2e/speed.spec.ts`, the 1 MB document, alone on the machine, 4 runs): typing and dragging stay under 16 ms with word ageing on, and with a search open. A compare step is reported separately, like distant jumps.
- [ ] **Accessibility and screenshots:** every mode, both themes, 1280, 768 and 375 px, reviewed by eye.
- [ ] **Planted bugs:** at least 15 across the new code; every one must be caught.
- [ ] **Docs:** `LEARN.md` section (what we built, complexity, 5 interview questions, rejected options), `DECISIONS.md`, `BENCHMARKS.md`, and the change to section 5 of `PHASE5.md`.
- [ ] **One independent review** of the whole branch, then fix what matters, each fix with a test that failed first.
- [ ] **Stop** and show the result for approval.
