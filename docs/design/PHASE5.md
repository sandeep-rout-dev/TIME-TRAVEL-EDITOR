# Phase 5 design: the website

**Status:** approved on 16 December 2026. Changed on 17 December 2026 with the part 2 plan: search runs on the page instead of in the worker (see section 5). Look: direction A, "Line map", plus word ageing from direction B. Mockup: [phase5-directions.html](phase5-directions.html).

## 1. Goal

A text editor that feels like a finished product and makes branching history obvious within seconds. Two audiences: someone writing, and a recruiter or interviewer who spends two minutes on it.

**Success means:**

- A first-time visitor can go back in time on the landing page without instructions.
- Typing and dragging through history never stutter.
- Every engine feature from Phases 1–4 can be reached from the interface.

**Not in this phase:** accounts, sync, real-time collaboration, rich text, AI features, deleting branches, replay links, deployment (Phase 7) and the full benchmark comparison (Phase 6).

**It fails if** history feels like a developer tool, if any text is ever lost without the user being told, or if a page claims a number we did not measure.

## 2. Approaches considered

**Look**

| Option | Trade-off | Result |
|---|---|---|
| A. Line map | Shows branches and merges clearly; takes space below the text | **Chosen** |
| B. Core sample | Quiet, and the text shows its own age; many branches are hard to read in a margin | Its word ageing is used for time blame |

**Where the engine runs**

| Option | Trade-off | Result |
|---|---|---|
| Everything on the page | Simplest, but opening a long document freezes the page | Rejected |
| Everything in a Web Worker | The page never blocks, but each keystroke and each scrub step waits for a message round trip | Rejected |
| Live history on the page, a copy in a worker | Two copies in memory; typing and scrubbing stay immediate | **Chosen** |

Rough measurements behind this (Node, 1 MB document, 7,601 versions, one run, other programs open; not for publishing):

| Task | Time | Where it runs |
|---|---:|---|
| Diff of neighbouring versions, worst of 1,999 | 1.1 ms | Page |
| Diff of two random versions, worst of 300 | 54 ms | Page |
| Search of every version | 333 ms | Worker |
| Load with full validation | 2,426 ms | Worker |
| Receiving a ready-made history in one message | 459 ms | Too long for one step, so it is sent in pieces |

## 3. Screens

| Address | Screen |
|---|---|
| `/` | Landing page |
| `/app` | Document list |
| `/app/:id` | Editor, including compare, search, blame and merge |
| `/under-the-hood` | Live stats and sharing visualiser |
| `/docs` | Architecture, algorithms and benchmarks |

### Editor

```
┌──────────────────────────────────────────────────────────────┐
│ Title      Saved on this device     Compare  Search time  ⌘K │
├──────────────────────────────────────────────────────────────┤
│                     the text, 60–65 characters wide          │
├──────────────────────────────────────────────────────────────┤
│ Version 11  Wrote the last line   09:53, Main     − fit +    │
│ Main  o──o──o──o──o────────o──o─────◎──●                     │
│                 ╲o──o──────────────╱  Mara laughs            │
│                    ╲───────o────────o  Shorter ending        │
└──────────────────────────────────────────────────────────────┘
```

- The map panel has a draggable height (120–360 px) and can be hidden with a shortcut. The text area never changes size while scrubbing, so the map cannot move under the pointer.
- The title is edited in place.
- Save status is one of: *Saving*, *Saved on this device*, *Could not save* (with Retry and Download a copy).

### The line map

- **One control.** It is both the version tree and the timeline scrubber.
- **Across:** versions in the order they were made, evenly spaced. **Down:** one row per line.
- **What a line is:** a version's first child continues its line; every later child starts a new one. This never changes as the document grows, so lines keep their colour and name. A merge counts as a child only of the version it was merged into, and gets a connector from the other line.
- **Rows are reused** once a line has ended, so the map stays short.
- **Colours:** six line colours, then they repeat. A name label always accompanies the colour.
- **Names:** the oldest line is *Main*; others are *Branch 2*, *Branch 3* and so on until renamed.
- **Bookmarks** show as a flag with their label.
- **Dragging** previews versions and follows the line under the pointer. Releasing lands on that version. Esc during a drag returns to where it started.
- **Hover** shows a card: summary, time, line, and the changed words. Hover never changes the document.
- **Zoom and pan** by wheel, pinch, buttons or keys. When stops would be closer than 10 px they merge into one stop with a count. Only what is on screen is drawn.
- **Keyboard:** left/right moves along a line, up/down moves between lines, Home/End jumps to the ends. Screen readers hear "Version 11, Wrote the last line, Main".

### Writing in the past

Landing on an old version shows a slim notice: *You're at version 4. Typing here starts a new branch*, with **Back to latest**. Typing then creates the branch and the new line appears on the map. The notice is shown only when the version already has a child.

### Time features

- **Compare:** pick two versions on the map, side by side or inline, by word or by character. Next/previous change buttons and a count. Removed text is struck through and added text underlined, so colour is not the only cue.
- **Search time:** type a phrase to get a list of when it appeared and disappeared, and to light up matching stops on the map. Selecting a result goes to that version and highlights the phrase.
- **Time blame (word ageing):** a switch. Recent words take the colour of the line that wrote them and settle into normal ink as they age, in five steps ranked by version. Pointing at or placing the caret in a word names its version, time and line, and marks that stop.
- **Merge:** choose a line to merge into the current one. If nothing conflicts, show the result and a Merge button. Otherwise step through conflicts with *Keep ours*, *Keep theirs*, *Keep both* or *Write my own*, using the real line names, with the result visible throughout. Nothing is saved until Finish.

### Command palette and shortcuts

Ctrl/⌘ K opens the palette. It covers every action and lists its shortcut.

| Action | Keys |
|---|---|
| Undo / redo through history | Ctrl Z / Ctrl Shift Z |
| Back / forward one version | Alt , / Alt . |
| Bookmark this version | Alt K |
| Compare | Alt C |
| Search time | Ctrl Shift F |
| Word ageing | Alt B |
| Show or hide the map | Alt M |

On a Mac, ⌘ replaces Ctrl, and Ctrl replaces Alt, because Option types characters there. Any pair that clashes with a browser or a screen reader in testing gets changed. All actions stay reachable through the palette.

### Document list, settings and file handling

- List: title, first words, last edited, number of versions. New, rename, download, import, delete. Delete asks first and says how many versions will go.
- The first visit opens a short sample document with a branch and a merge, so the map is never empty on first sight.
- Settings: theme (system, light, dark), text size, how long a pause starts a new version.
- Download: plain text of any version, or the whole history as a file. Import accepts a history file or a text file.

### Landing page

1. Headline that travels back through its own earlier drafts on the map below it. It moves by itself once, then waits for the visitor.
2. A real, small editor running the real engine.
3. How it works: an animated diagram of two versions sharing nodes.
4. Measured numbers, each linked to its benchmark.
5. Questions and answers, then the footer.

The landing page loads no editor code until the visitor reaches the live demo.

### Under the hood

Real figures for the open document (versions, nodes, shared nodes, stored size, size of full copies) and an interactive picture of two chosen versions' trees. Shared nodes are outlined and new ones filled. Large trees show the changed paths and fold the rest into counts. Every calculated figure is labelled as calculated.

## 4. Design system

- **Tokens:** the direction A values in the mockup, as CSS variables used through Tailwind. Components never contain raw colours.
- **Type:** Overpass, with Overpass Mono for numbers. Both are served from our own site, so the app works offline and contacts no third party.
- **Motion:** scrubbing is never animated. Panels 160 ms, jumps 240 ms. `prefers-reduced-motion` turns movement off.
- **Contrast:** at least 4.5:1 for text and 3:1 for controls and map lines, checked automatically in both themes. Any token that misses is adjusted.
- **Sizes:** designed for 1280 px and up, fully supported from 768 px. On phones the reading pages work fully, and the editor works with the map collapsed.

## 5. How it fits together

> **Changed in part 2:** the worker keeps no copy of the history. Measuring showed that searching takes at most 0.3 ms per version, so the page does it in slices of 4 ms. The worker does storage, import and export.

```
 page                                             worker
 CodeMirror ⇄ live History ── save batch ───────▶ IndexedDB + copy of History
     ▲             │        ◀── saved / failed ──  search, import, export
     └── diff ─────┘        ◀── history, in pieces on open
```

- **The engine owns history.** CodeMirror's own undo is not loaded. Each edit in the editor goes to the engine; each version change goes to the editor as a diff, never as a full text replacement.
- **Opening:** the worker reads and validates the document, sends the current text first (shown read-only), then the records in pieces small enough to keep the page responsive. Editing unlocks when all have arrived.
- **Saving:** 500 ms after the last edit, at least every 3 s while typing, and when the tab is hidden. The page marks a batch as saved only after the worker confirms it. A sudden crash can lose at most the last few seconds.
- **One writer per document:** a Web Lock is held while a document is open. A second tab opens it read-only and says why, with a button to take over once the first tab closes.
- **Offline:** a service worker stores the app's files, so it opens without a connection.

### Changes needed in `packages/core`

Found by trying real editor input against the engine:

| # | Problem | Change |
|---|---|---|
| 1 | One word typed with an input method (as for Hindi) made 5 versions, because each update replaces the word so far | Group the updates of one composition into one edit |
| 2 | Replacing 3 matches at once made 3 versions, so one undo would restore only one of them | Let one edit contain several changes, stored as one version |
| 3 | 3 emoji made 3 versions, because an emoji is two code units and is treated as a paste | Treat one typed visible character as one keystroke |
| 4 | Line names have nowhere to live | Store names with the document, keyed by the line's first version, and include them in export and import |
| 5 | Records can only be loaded all at once | Let a history be built from records in pieces, also used to keep the worker's copy up to date |
| 6 | The store saves only a History it holds itself | Let it write a batch made by the page |

Each gets unit and property tests first. Files saved or exported by the current version must still open.

### Structure

`apps/web` holds the site: `engine/` (worker, saving, locking; no React), `editor/` (CodeMirror link), `map/` (layout as plain functions, plus drawing), `features/` (compare, search, blame, merge), `pages/` and `ui/`. Stack: React, Vite, Tailwind, shadcn/ui, Framer Motion, CodeMirror 6. No diff, rope or history library is added.

## 6. When things go wrong

| Situation | What the user sees |
|---|---|
| Damaged document | Opens with the versions that survived, says how many were set aside, and offers them as a download |
| Unreadable document | Explanation, and a download of the raw data |
| Storage full or blocked | *Could not save*, Retry, and Download a copy. Writing can continue |
| Browser may clear our storage | We ask the browser to keep it. If it refuses, a notice suggests downloading a copy |
| Import of a wrong file | What was wrong; nothing is changed |
| Worker stops | It restarts and saves again from the page's live history |

## 7. Build order

Each part ends with a demo, screenshots in both themes, the docs updated (`LEARN.md`, `DECISIONS.md`) and your approval.

1. **Editor:** core changes 1–6, storage and worker, document list, writing, line map with scrubbing, palette, settings, themes.
2. **Time features:** compare, search, word ageing, merge.
3. **Public pages:** landing, under the hood, docs, offline support.

## 8. How we check it

- **Core:** unit and property tests, as before.
- **Editor link:** a property test makes random edits and jumps, and checks that the editor text always equals the engine's text.
- **Map:** property tests that every version has exactly one stop, no two lines overlap, and lines keep their identity as versions are added.
- **Journeys (Playwright):** write, go back, branch, merge, reload, two tabs, failed save, import and export, keyboard only.
- **Screenshots:** every screen in both themes at 1280 and 768 px, reviewed before showing you.
- **Speed, measured in Chrome on this machine with the 1 MB, 7,600-version document:** no step over 16 ms while typing or dragging to neighbouring versions, and none over 50 ms while opening. Jumps between distant versions are reported separately, because the diff alone can take longer than one frame.
- **Landing page:** Lighthouse 95 or more.

## 9. Left to the builder

Exact icon set, panel widths, card layout, sample document wording and row-packing details, as long as sections 3 and 4 hold.
