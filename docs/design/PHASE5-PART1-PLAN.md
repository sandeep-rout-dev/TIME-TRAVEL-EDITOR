# Phase 5, part 1: editor plan

**Goal:** a working editor at `/app`: write, travel through history on the line map, branch, and find everything still there after a reload.

**Architecture:** the live `History` stays on the page, so typing and scrubbing are immediate. A Web Worker owns IndexedDB: it validates documents, sends them to the page in pieces, and writes the batches the page produces. CodeMirror shows text only; every edit goes to the engine, and every version change comes back as a diff.

**Stack:** React 19, Vite 8, Tailwind 4, shadcn/ui, Framer Motion (`motion`), CodeMirror 6, wouter (routing), Vitest, fast-check, Playwright, axe.

**Design:** [PHASE5.md](PHASE5.md). Read both; the design explains why.

## Rules for every task

- Test first: write the test, see it fail, write the code, see it pass, commit.
- No rope, diff, immutable-data or history library. CodeMirror's `history()` is not loaded.
- Files saved or exported by the current version must still open.
- Components use design tokens only, never raw colours. Values come from direction A in [phase5-directions.html](phase5-directions.html).
- Text contrast at least 4.5:1; controls and map lines at least 3:1; both themes.
- Scrubbing is never animated. Panels 160 ms, jumps 240 ms. `prefers-reduced-motion` turns movement off.
- Fonts are served from our own site. The app contacts no third party.
- Plain commit messages with no trailers.
- `npm test` and `npm run typecheck` pass before every commit.

## Easy to miss

Conditions the design implies but does not spell out. Each has a test in the task shown.

1. **Jumping in the middle of composing a word** (Hindi input): the word must be kept whole, then the jump happens. Task 7.
2. **Pasting text from Windows** with `\r\n` line ends: editor and engine offsets must still agree. Task 7.
3. **Closing the tab after a save has failed:** the browser must warn first. Task 6.
4. **The document is deleted in another tab while open here:** writing is not lost; offer to keep it as a new document. Task 6.
5. **Opening an address for a document that doesn't exist:** a clear message and a link to the list, not a blank page. Task 10.

## Files

```
packages/core/src/
  history.ts            edits with several changes, composition, lines and their names
  persist/assemble.ts   new: builds a History from trusted records, piece by piece
  persist/codec.ts      snapshot, line names
  persist/store.ts      writeBatch, snapshot, prune, line names
apps/web/
  src/engine/           protocol.ts host.ts worker.ts client.ts session.ts
  src/editor/           link.ts Editor.tsx
  src/map/              layout.ts LineMap.tsx
  src/pages/            Documents.tsx EditorPage.tsx
  src/features/         commands.ts Palette.tsx Settings.tsx sample.ts
  src/ui/               tokens.css theme.ts and shadcn components
  e2e/                  journeys, screenshots, speed
```

---

## Task 1: One edit, one version

**Files:** modify `packages/core/src/history.ts`, `src/index.ts`; test `test/edits.test.ts`, extend `test/history.property.test.ts`.

**Produces:**

```ts
export interface TextChange { from: number; to: number; text: string }
export interface ApplyOptions { /** Same value for every update of one composition. */ composition?: number }
History.apply(changes: readonly TextChange[], options?: ApplyOptions): Version
```

Changes are sorted, do not overlap, and use offsets from before the edit (what CodeMirror reports).

- [ ] **Write failing tests**

```ts
test('replacing three matches is one version and one undo', () => {
  const h = new History('aaa bbb ccc')
  h.apply([{ from: 0, to: 3, text: 'x' }, { from: 4, to: 7, text: 'x' }, { from: 8, to: 11, text: 'x' }])
  expect([h.size, h.text(), h.head.sealed]).toEqual([2, 'x x x', true])
  expect(h.text(h.undo().id)).toBe('aaa bbb ccc')
})
test('one composed word is one version', () => {
  const h = new History('')
  let last = ''
  for (const s of ['n', 'na', 'नम', 'नमस', 'नमस्ते']) { h.apply([{ from: 0, to: last.length, text: s }], { composition: 1 }); last = s }
  expect([h.size, h.text(), h.head.summary.preview, h.head.summary.inserted, h.head.summary.deleted]).toEqual([2, 'नमस्ते', 'नमस्ते', 6, 0])
})
test('emoji typed one after another share a version; a pasted word does not', () => {
  const h = new History('')
  for (const e of ['😀', '👩‍💻', '🇮🇳']) h.insert(h.head.rope.length, e)
  expect(h.size).toBe(2)
  h.insert(h.head.rope.length, 'pasted')
  expect(h.size).toBe(3)
})
```

Also test: composing after a letter joins that word's version; composing after a space starts a new one; two compositions separated by a space make two versions; a change outside the composed range is an ordinary edit; overlapping or unsorted changes throw `RangeError` and change nothing; no changes returns the head.

- [ ] **Run** `npm test -w @rootline/core -- edits`. Expected: fails, `h.apply is not a function`.
- [ ] **Implement.**
  - One change without `composition` goes through the existing `insert`/`delete`/`replace`.
  - Several changes apply right to left under one version id, then seal. The summary adds up lengths and uses the first change's position and text.
  - For a composition, the open version remembers the composed range and the summary from before it. A later update inside that range joins whatever the time or kind, and the summary is rebuilt from the saved one plus the text now in the range.
  - "One keystroke" means one visible character by `Intl.Segmenter`, with a fast path for length 1. It replaces both `text.length` checks, in `canJoin` and at the end of `edit`.
- [ ] **Extend the property test** with multi-change and composition actions, compared with the string model. Expected: all pass, including the existing 145.
- [ ] **Commit** `feat(core): store multi-change edits and composed words as one version`

## Task 2: Lines and their names

**Files:** modify `history.ts`, `persist/codec.ts`, `persist/store.ts`; test `test/lines.test.ts`, `test/persist.test.ts`.

**Produces:**

```ts
History.lineOf(id: number): number          // the id of the line's first version; 0 is Main
History.lines(): number[]                   // line ids, ascending
History.lineName(line: number): string      // given name, or 'Main', 'Branch 2', 'Branch 3' …
History.nameLine(line: number, name: string): void   // trims; an empty name restores the default
History.lineNames: ReadonlyMap<number, string>       // given names only
```

`SaveBatch`, `DocMeta`, `LoadInput` and the export file gain an optional `lineNames: [number, string][]`.

- [ ] **Write failing tests**

```ts
test('the first child continues the line and later children start new ones', () => {
  const h = new History('a', { now: () => 0 })
  h.insert(1, 'b '); h.checkout(0); h.insert(1, 'c '); h.checkout(1); h.insert(3, 'd ')
  expect([0, 1, 2, 3].map((v) => h.lineOf(v))).toEqual([0, 0, 2, 0])
})
test('a merge stays on the line it was merged into and is not the other side\'s child', () => {
  const h = new History('one two'); h.insert(0, 'A '); h.checkout(0); h.insert(7, ' B'); h.merge(2, 1)
  expect(h.lineOf(3)).toBe(2)
  h.checkout(1); h.insert(0, 'Z ')
  expect(h.lineOf(4)).toBe(0)
})
```

Also test: default and given names; names survive save and load, and export and import; a document and a file without `lineNames` still load; names of lines lost to damage are dropped; invalid name entries are ignored. Property: existing versions never change line as the history grows.

- [ ] **Run** `npm test -w @rootline/core -- lines`. Expected: fails.
- [ ] **Implement.** Keep the line id per version in `add()`, O(1), counting only children whose first parent is this version. Keep the export format at version 1, since the field is optional.
- [ ] **Run all tests, commit** `feat(core): give branches stable lines with names`

## Task 3: Load in pieces, save from the page

**Files:** create `persist/assemble.ts`; modify `codec.ts`, `store.ts`, `history.ts`, `index.ts`; test `test/assemble.test.ts`, `test/persist.test.ts`.

**Produces:**

```ts
class HistoryAssembler {                       // input is trusted: already validated by loadHistory
  constructor(maxLeaf: number)
  addNodes(records: readonly NodeRecord[]): void          // children before parents
  putVersions(records: readonly VersionRecord[]): void    // in id order; an existing id is replaced
  finish(head: number, nextNodeId: number, lineNames?: readonly [number, string][]): { history: History; writer: HistoryWriter }
}
HistoryWriter.snapshot(): SaveBatch            // all live nodes and versions with their stored ids, nodes ascending
DocumentStore.snapshot(history: History): SaveBatch
DocumentStore.writeBatch(id: string, batch: SaveBatch, info: { size: number; maxLeaf: number; preview: string }): Promise<void>
DocumentStore.prune(id: string, history: History): Promise<number>   // removes nodes unused when `history` was loaded
```

- [ ] **Write failing tests**
  - Random scenario, saved, loaded, snapshot, cut into pieces of 1, 7 and 1,000 records, assembled: every version has equal text, parents, label, times, line and blame, and neighbours still share nodes (reuse the round-trip checks in `persist.test.ts`).
  - Type into the assembled history, `writer.collect()`, `writeBatch`, then `load` from the store: equal. Repeat for three rounds of edits.
  - A `writeBatch` that fails leaves the stored document unchanged, and collecting again includes everything.
  - `writeBatch` during a rename keeps the new title; for a removed document it rejects with `no document`.
  - `prune` removes only unused nodes, also when a `writeBatch` lands between `load` and `prune`.
- [ ] **Run** `npm test -w @rootline/core -- assemble`. Expected: fails.
- [ ] **Implement.** The assembler uses each record's own hash and does not recompute it. `prune` only touches ids below the `nextNodeId` seen at load; ids are never reused, so new nodes are safe. Rewrite `compact` on top of `prune`, and share the transaction code between `save` and `writeBatch`.
- [ ] **Run all tests, commit** `feat(core): assemble histories in pieces and write batches from outside`

## Task 4: The web app's base

**Files:** create `apps/web` (`package.json` named `@rootline/web`, Vite and TypeScript config, `index.html`, `src/main.tsx`, `src/ui/tokens.css`, `src/ui/theme.ts`, shadcn components), `playwright.config.ts`; modify root `package.json` (`workspaces: ["packages/*", "apps/*"]`, scripts `dev`, `build`, `e2e`); test `src/ui/tokens.test.ts`, `e2e/base.spec.ts`.

**Produces:** CSS variables `--bg --sheet --ink --soft --line --line-1 … --line-6 --add --del --on`, set on `[data-theme]`; `theme.ts` exports `setTheme('system' | 'light' | 'dark')`.

- [ ] **Write failing tests**
  - `tokens.test.ts` reads `tokens.css` and checks the contrast of `--ink`, `--soft` and every `--line-n` on `--bg` and `--sheet`, and of `--on` on `--line-1`, in both themes: at least 4.5. Line colours are also used for words in part 2, so they follow the text rule.
  - `base.spec.ts`: `/app` renders, no request leaves the site, and the theme follows the system and survives a reload without flashing the other theme.
- [ ] **Implement.** Start with the mockup's values; `--line-1` to `--line-3` are its `--l0` to `--l2`. Choose the other three to be clearly distinct, and adjust any that fail. Fonts from `@fontsource`. An inline script in `index.html` sets the theme before first paint. Add shadcn button, dialog, dropdown-menu, command, tooltip, switch and input, restyled to the tokens.
- [ ] **Run** `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all pass.
- [ ] **Commit** `feat(web): add the app shell with design tokens and themes`

## Task 5: The storage worker

**Files:** create `src/engine/protocol.ts`, `host.ts`, `worker.ts`, `client.ts`; test `src/engine/host.test.ts` (Node, `fake-indexeddb`).

**Produces:**

```ts
interface Storage {                                   // what the page uses; implemented by client.ts
  list(): Promise<DocMeta[]>
  create(title: string, text?: string): Promise<string>
  rename(id: string, title: string): Promise<void>
  remove(id: string): Promise<void>
  open(id: string, on: { text(head: string, meta: DocMeta): void; nodes(r: NodeRecord[]): void; versions(r: VersionRecord[]): void }): Promise<OpenResult>
  write(id: string, batch: SaveBatch, info: { size: number; maxLeaf: number; preview: string }): Promise<void>
  exportFile(id: string): Promise<Uint8Array>         // gzipped history
  importFile(name: string, bytes: Uint8Array): Promise<string>   // history file (gzipped or not) or plain text
  rescued(id: string): Promise<string>                // quarantined records, or raw data if unreadable, as JSON
  onRestart(fn: () => void): void                     // the worker stopped and was replaced
}
interface OpenResult { head: number; nextNodeId: number; maxLeaf: number; report: LoadReport; lineNames: [number, string][] }
createHost(store: DocumentStore, post: (m: FromWorker, transfer?: Transferable[]) => void): (m: ToWorker) => Promise<void>
```

- [ ] **Write failing tests** against `createHost`, with no real worker: `open` sends `text` first and equal to the head's text, then nodes before the versions that use them, at most 2,000 records per message; a damaged document reports `dropped`; errors arrive as rejected promises with their message; text import turns `\r\n` and `\r` into `\n` and uses the file name as title; a wrong file is refused and adds no document; requests sent before a restart are rejected, not left waiting.
- [ ] **Implement.** Messages carry a request number. `prune` runs 5 s after an open. The client replaces a worker that errors, then calls `onRestart`.
- [ ] **Run all tests, commit** `feat(web): move document storage into a worker`

## Task 6: The document session

**Files:** create `src/engine/session.ts`; test `src/engine/session.test.ts` (fake `Storage`, fake timers).

**Produces:**

```ts
type SaveState = 'saving' | 'saved' | 'failed' | 'deleted'
type Phase = 'loading' | 'ready' | 'locked' | 'missing' | 'unreadable'
interface SessionView { phase: Phase; meta: DocMeta | null; previewText: string; save: SaveState; report: LoadReport | null; revision: number }
class DocSession {
  static open(storage: Storage, id: string, locks?: LockManager): DocSession
  history: History                                  // valid from 'ready' or 'locked'
  getView(): SessionView; subscribe(fn: () => void): () => void   // for useSyncExternalStore
  changed(): void                                   // call after any change to history; bumps revision
  flush(): Promise<void>; retry(): Promise<void>; takeOver(): void
  saveAsCopy(title: string): Promise<string>
  close(): Promise<void>
}
```

- [ ] **Write failing tests**
  - Saves 500 ms after the last change; during nonstop changes, at least every 3,000 ms; at once when the page is hidden.
  - Only one write runs at a time; changes made during it are saved next.
  - Failure gives `failed`, then retries after 2 s, 4 s, 8 s … up to 60 s; the next success contains everything. While there is unsaved work, `beforeunload` is cancelled.
  - `no document` gives `deleted`, with no retries; `saveAsCopy` stores the full history under a new id.
  - A second session on the same id is `locked`, does not write, and can take over after the first closes, reloading the newest version.
  - `onRestart` while open saves again from the page's history.
  - Missing id gives `missing`.
- [ ] **Implement.** Lock name `rootline:<id>`. Build records in slices that yield after 8 ms, so opening never blocks for long.
- [ ] **Run all tests, commit** `feat(web): add document sessions with autosave and locking`

## Task 7: Connect the editor

**Files:** create `src/editor/link.ts`, `Editor.tsx`; test `src/editor/link.test.ts`.

**Produces:**

```ts
changesOf(tr: Transaction): TextChange[]
jump(h: History, from: number, to: number): TransactionSpec     // diff as changes; caret at the last change; marked as ours
class EditorLink {
  constructor(parent: HTMLElement, session: DocSession, on: { shown(id: number): void })
  shown: number
  preview(id: number): void      // shows a version without moving the head
  land(id: number): void         // makes it current
  cancelPreview(): void
  undo(): void; redo(): void; focus(): void; destroy(): void
}
```

- [ ] **Write failing tests**
  - Property: random edits (several changes at once, compositions, emoji, `\r`) and random `jump`s between any versions, on `EditorState` alone: the editor text always equals `h.text(shown)`.
  - Editing while previewing lands on the previewed version first, then branches from it.
  - In a browser: a jump asked for during composition waits for `compositionend`, and the word is one version.
  - In a browser: pasting `'a\r\nb'` gives `'a\nb'` in both editor and engine.
  - Undo and redo move through the version tree, and the caret goes to the change.
- [ ] **Implement.** `EditorState.lineSeparator.of('\n')` keeps offsets equal to the engine's; a clipboard filter normalises pasted text. Use the stock key bindings without its history, drop-cursor and spell check on. Read-only while loading or locked, through a compartment.
- [ ] **Run all tests, commit** `feat(web): link CodeMirror to the history engine`

## Task 8: Map layout

**Files:** create `src/map/layout.ts`; test `src/map/layout.test.ts`.

**Produces:**

```ts
interface MapLayout { rowOf: Map<number, number>; rows: number; links: { from: number; to: number; merge: boolean }[] }
interface View { from: number; pxPerVersion: number; width: number }      // from: version at the left edge
interface Stop { line: number; row: number; first: number; last: number; count: number; x: number }
layoutMap(h: History): MapLayout
stopsIn(h: History, l: MapLayout, v: View, keep: ReadonlySet<number>): Stop[]   // keep: never merged with others
pick(stops: readonly Stop[], x: number, y: number, rowHeight: number): Stop | null
step(h: History, id: number, dir: 'back' | 'forward' | 'up' | 'down' | 'start' | 'end'): number
```

- [ ] **Write failing tests**
  - Properties over random histories: Main is row 0; two lines sharing a row never overlap, counting their connectors; every version in view belongs to exactly one stop; counts add up; stops on one row are at least 10 px apart, except beside a kept one.
  - Panning without zooming does not regroup stops.
  - `pick` at (x of version 5, row 0) returns the nearest stop on row 0, even when a stop on row 1 is closer across. This is the mockup bug.
  - 7,600 versions with 200 lines: `layoutMap` under 10 ms and `stopsIn` under 2 ms, taking the median of 20 runs.
- [ ] **Implement.** A line occupies the span from its parent version to its last version or last outgoing merge. Give each line, in order of start, the lowest free row. Group by fixed blocks of versions whose size is the smallest power of two at least 10 px wide, which makes panning stable. `pick` weighs vertical distance 4 times.
- [ ] **Run all tests, commit** `feat(web): lay out history as a line map`

## Task 9: The line map

**Files:** create `src/map/LineMap.tsx`; test `e2e/map.spec.ts`.

**Consumes:** `layout.ts`; `EditorLink.preview/land/cancelPreview`; `DocSession` view.

**Produces:** `<LineMap session link shown onShown />`

- [ ] **Write failing browser tests** on a prepared document with a branch and a merge: dragging along Main shows only Main's versions; release lands; Esc during a drag restores the start; the text area and map do not move during a drag; arrow keys, Home and End follow `step`; wheel and buttons zoom around the pointer and Fit shows everything; hovering for 150 ms shows summary, time, line name and changed words without changing the text; `aria-valuetext` is `Version 11, Wrote the last line, Main`.
- [ ] **Implement.** SVG with 45° bends as in the mockup, drawing only `stopsIn` results. At most one preview per animation frame. The map follows the head while writing, unless the user has panned away.
- [ ] **Summaries** such as *Wrote "harbour wall"*, *Deleted "slowly"*, *Replaced "a" with "b"* and *Merged Mara laughs into Main* come from a tested `describe(h, id): string` in `layout.ts`'s neighbour `src/map/describe.ts`.
- [ ] **Run all tests, commit** `feat(web): add the line map with scrubbing`

## Task 10: The editor page

**Files:** create `src/pages/EditorPage.tsx`; test `e2e/editor.spec.ts`.

- [ ] **Write failing browser tests**
  - Type, reload: the text and map are unchanged.
  - Go back, see *You're at version 4. Typing here starts a new branch*, type, and a new line appears. No notice on a version without children. **Back to latest** returns to the newest version.
  - Rename a line and bookmark a version from the map; both survive a reload.
  - Status shows *Saving*, *Saved on this device*, and *Could not save* with Retry and Download a copy.
  - A second tab is read-only, says why, and can take over once the first closes.
  - A damaged document says how many versions were set aside and offers them as a download. An unreadable one offers its raw data. An unknown address says the document isn't on this device and links to the list.
  - The map panel resizes between 120 and 360 px and can be hidden; both are remembered. Below 768 px it starts collapsed.
- [ ] **Implement** the layout in the design's section 3.
- [ ] **Run all tests, commit** `feat(web): add the editor page`

## Task 11: Documents, sample and settings

**Files:** create `src/pages/Documents.tsx`, `src/features/Settings.tsx`, `src/features/sample.ts`; test `sample.test.ts`, `e2e/documents.spec.ts`.

- [ ] **Write failing tests**
  - First visit: the list holds one sample with at least 12 versions, two branches and one merge, built through the engine. Deleting it does not bring it back.
  - New, rename, import (history or text) and download (text of the shown version, or the history file). A downloaded history imports as an equal document.
  - Delete asks first and names the document and its number of versions.
  - Importing a wrong file says what was wrong and changes nothing.
  - Settings: theme, text size (16 to 22 px), and pause length (0.5 to 5 s, used by documents opened afterwards).
  - Empty list, loading and storage-blocked states each have a message and a next step. If the browser refuses persistent storage, a notice suggests downloading a copy.
- [ ] **Implement.** The sample uses the harbour text from the mockup.
- [ ] **Run all tests, commit** `feat(web): add the document list, sample and settings`

## Task 12: Palette and shortcuts

**Files:** create `src/features/commands.ts`, `Palette.tsx`; test `commands.test.ts`, `e2e/keyboard.spec.ts`.

**Produces:** `interface Command { id: string; title: string; keys?: string; enabled(): boolean; run(): void }` and one list used by the palette, the shortcuts and the tooltips.

| Action | Keys | On a Mac |
|---|---|---|
| Palette | Ctrl K | ⌘ K |
| Undo / redo through history | Ctrl Z / Ctrl Shift Z | ⌘ Z / ⌘ Shift Z |
| Back / forward one version | Alt , / Alt . | Ctrl , / Ctrl . |
| Bookmark this version | Alt K | Ctrl Shift K |
| Show or hide the map | Alt M | Ctrl M |

Ctrl K on a Mac already deletes to the end of the line, so bookmarking uses Ctrl Shift K there. Compare, search and word ageing join the list in part 2.

- [ ] **Write failing tests:** no two commands share keys; every action on the page is in the list; the whole write, go back, branch, return journey works by keyboard alone; focus returns to the text when the palette closes.
- [ ] **Run all tests, commit** `feat(web): add the command palette and shortcuts`

## Task 13: Proof and review

**Files:** create `e2e/screens.spec.ts`, `e2e/a11y.spec.ts`, `e2e/speed.spec.ts`; modify `README.md`, `docs/LEARN.md`, `docs/DECISIONS.md`, `docs/BENCHMARKS.md`.

- [ ] **Screenshots** of every screen and state, both themes, 1280 and 768 px, plus the list at 390 px. Look at each one and fix what is off.
- [ ] **Accessibility:** axe finds no violations on any screen in either theme.
- [ ] **Speed** in Chrome with a 1 MB document of 7,600 versions: no step over 16 ms while typing or dragging between neighbours, and none over 50 ms while opening. Report distant jumps separately. Record real results, including any miss.
- [ ] **Planted bugs:** break each new core and layout rule in turn, and confirm a test catches it, as in earlier phases.
- [ ] **Docs:** LEARN section (simple explanation, complexity, 5 interview questions, rejected options), new decisions from number 42, measured numbers, README status and how to run the app.
- [ ] **Commit** `docs: record Phase 5 part 1 results and learning notes`, then show the demo and stop for approval.

## Order

Tasks 1 → 2 → 3 change the engine. 4 stands alone. 5 and 6 need 3 and 4. 7 needs 1 and 6; 8 needs 2. 9 needs 7 and 8. 10 → 11 → 12 → 13 follow.
