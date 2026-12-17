# Phase 5, part 3: public pages plan

**Goal:** a landing page where a visitor travels back in time within seconds, a page that shows the data structure at work, the documentation as web pages, and an app that opens without a connection.

**Architecture:** the site becomes two entry points. Reading pages (landing, docs) are drawn to HTML when the site is built, so they appear at once and work without JavaScript. The app (document list, editor, under the hood) loads separately. A service worker written by hand keeps every file for offline use.

**Stack:** as before. One new development dependency, `lighthouse`, for measuring. The unused `motion` package is removed: what moves on these pages is simple enough for CSS.

**Design:** [PHASE5.md](PHASE5.md), sections 3 (Landing page, Under the hood), 4, 5 (Offline) and 8. Look: direction A in [phase5-directions.html](phase5-directions.html).

## Three things found while preparing

**1. The site is one file today: 229 KB compressed.** A landing page would load the whole editor before showing a headline. So the pages are split, and the editor loads only when a visitor reaches the live demo.

**2. A short document has almost no tree to show.** The engine stores text in pieces of up to 256 characters, so a sentence is a single node and the sample is only a few. Under the hood therefore offers two views, and always says which one is on screen:
  - *As stored:* the document's real nodes, pieces of up to 256 characters.
  - *Magnified:* the same versions rebuilt by the same engine with pieces of up to 16 characters, so there is a tree to look at. This is the default for short documents.

**3. Counting every node of a long history is quick** (7,600 versions, 109,758 nodes: 40–85 ms in Node), but too long for one step, so it runs in slices like the search.

## Pages

```
/                                                   /under-the-hood
┌──────────────────────────────────────────────┐    ┌──────────────────────────────────────────────┐
│ Rootline      How it works  Under the hood   │    │ Document [Harbour, late ▾]                   │
│                              Docs  [Open app]│    │ 13 versions   21 nodes   1.2 KB stored  …    │
│ Every draft is still here.                   │    ├──────────────────────────────────────────────┤
│ Rootline is a text editor where you can …    │    │ [Version 7 ▾]  →  [Version 8 ▾]              │
│ [Start writing]                              │    │ (As stored | Magnified)                      │
│ First draft  Second draft  Third draft   Now │    │            ○ v7           ● v8               │
│ ━━━○━━━━━━━━━━━○━━━━━━━━━━━○━━━━━━━━━━━━●━━━│    │          ○     ○ ───────●     ●              │
├──────────────────────────────────────────────┤    │         ○ ○   ○ ○           ●   ○            │
│ Try it: a small, real editor with its map    │    │ ○ shared, stored once   ● new in version 8   │
├──────────────────────────────────────────────┤    │ 9 of 12 nodes shared                         │
│ How it works: two versions sharing nodes     │    ├──────────────────────────────────────────────┤
├──────────────────────────────────────────────┤    │ the line map, to pick the two versions       │
│ Measured: 3 numbers, each linked to its test │    └──────────────────────────────────────────────┘
├──────────────────────────────────────────────┤
│ Questions and answers                        │    /docs, /docs/algorithms, /docs/benchmarks
│ Footer                                       │    text in one column, contents on the left
└──────────────────────────────────────────────┘
```

**Headline drafts** (from the approved mockup): *A text editor with history.* → *A text editor that remembers.* → *Nothing you write is lost.* → *Every draft is still here.*

## Rules for every task

- All rules from parts 1 and 2 still hold.
- **No claim without evidence.** Every number on a page comes from one list, and a test finds each of them in `docs/BENCHMARKS.md`. Calculated figures are labelled *calculated*. No "first", "fastest" or "better than".
- Under the hood shows real figures from the open document, never examples.
- Reading pages work at 360 px, without JavaScript, and with reduced motion (nothing moves by itself).
- The site still contacts no third party.

## Easy to miss

1. **Opening `/app/…` directly, or reloading it,** must never flash the landing page. Task 1.
2. **A new version of the site while a tab is open:** the old tab keeps working, says an update is ready, and never reloads over unsaved writing. Task 6.
3. **Going offline before ever opening the editor:** after one visit to any page, the app still opens. Task 6.
4. **Under the hood for a document that is open and being edited in another tab:** it reads what is stored, without taking the document over. Task 4.
5. **A headline that changes by itself** must not move the page, and must be readable by a screen reader as one heading. Task 2.

## Files

```
apps/web/
  index.html  app.html          the two entry points
  build/prerender.ts            draws the reading pages to HTML; Vite plugin
  build/offline.ts              lists the built files for the service worker; Vite plugin
  public/                       icons, manifest
  src/site.tsx                  entry for reading pages
  src/main.tsx                  entry for the app
  src/pages/Landing.tsx  Docs.tsx  UnderTheHood.tsx  numbers.ts
  src/landing/                  Headline.tsx  Demo.tsx  Sharing.tsx
  src/engine/memory.ts          a session that saves nothing, for the demo
  src/hood/                     tree.ts (layout, folding)  stats.ts  Tree.tsx
  src/offline/                  sw.ts  register.ts
packages/core/src/inspect.ts    walks nodes, counts sharing
```

---

## Task 1: Two entry points

**Files:** create `app.html`, `src/site.tsx`, `build/prerender.ts`, a first plain `pages/Landing.tsx`; modify `vite.config.ts`, `main.tsx`, `index.html`, `package.json`; test `e2e/site.spec.ts`.

- `/`, `/docs` and its pages are written as HTML files by the build with `react-dom/server`, then made interactive in the browser. Everything under `/app`, and `/under-the-hood`, is served `app.html`. The development and preview servers follow the same rule, and Phase 7 repeats it for Vercel.
- An unknown address gets a page saying so, with links.

- [ ] **Write failing tests:** with JavaScript off, `/` shows its heading, text and links; `/app/x` opened directly never contains the landing heading, checked from the first byte; the theme does not flash on either entry; the landing page loads no CodeMirror, no engine and no worker.
- [ ] **Implement, commit** `feat(web): separate the reading pages from the app`

## Task 2: The headline that travels

**Files:** create `landing/Headline.tsx`; test `headline.test.ts`, `e2e/landing.spec.ts`.

**Produces:** `Headline({ drafts })`, and `nextDraft(state, event)` as a plain function.

- A line map of four stops under the headline. Pointing at, focusing, tapping or dragging to a stop shows that draft at once.
- Once, 1.2 s after loading, it steps back to the first draft and returns to *Now*, 700 ms a step. Any action by the visitor stops it for good.
- The space for the tallest draft is always reserved. The page's `h1` is *Every draft is still here*; the changing copy is hidden from screen readers, and the stops are a labelled slider.

- [ ] **Write failing tests:** the automatic run goes 4, 3, 2, 1, 4 and ends; it never starts with reduced motion; a visitor's action stops it; nothing below the headline moves at 360, 768 and 1280 px; keyboard and touch both work.
- [ ] **Implement, commit** `feat(web): a headline that goes back through its drafts`

## Task 3: The rest of the landing page

**Files:** create `landing/Demo.tsx`, `landing/Sharing.tsx`, `engine/memory.ts`, `pages/numbers.ts`; test `memory.test.ts`, `numbers.test.ts`, `e2e/landing.spec.ts`.

**Produces:**

```ts
class MemorySession { history; getView(); changed(); subscribe(fn) }     // what EditorLink and LineMap need, nothing stored
const NUMBERS: { value: string; what: string; source: string }[]         // `source` is a heading in BENCHMARKS.md
```

- **Live demo:** the sample document in the real editor with the real map. Its code loads when it is one screen away, into space already reserved. *Keep this* saves it as a document and opens it in the app.
- **How it works:** the sharing diagram from the mockup. One edit copies a path; the rest is shared. It plays once when it comes into view, and has a *Show again* button.
- **Numbers:** stored size against full copies (calculated), time to open any version, time to search every version, each with the document it was measured on and a link to `/docs/benchmarks`.
- **Questions:** where is my writing kept; what if I clear my browser; does it work offline; how is this different from undo, and from Git; how large can a document be. Answers state limits plainly, such as only Chrome having been tested.

- [ ] **Write failing tests:** every number is in `BENCHMARKS.md` under its heading; typing in the demo adds a stop and dragging goes back; nothing is stored until *Keep this*; no layout shift when the demo arrives.
- [ ] **Implement, commit** `feat(web): finish the landing page`

## Task 4: Under the hood

**Files:** create `packages/core/src/inspect.ts`, `hood/tree.ts`, `hood/stats.ts`, `hood/Tree.tsx`, `pages/UnderTheHood.tsx`; test `inspect.test.ts`, `tree.test.ts`, `e2e/hood.spec.ts`.

**Produces:**

```ts
class Census { constructor(h: History); advance(until?: number): boolean; readonly versions; nodes; references; characters; copies }
magnify(h: History, maxLeaf: number): History                 // the same versions, ids and parents, in smaller pieces
shownTree(a: Rope, b: Rope, limit: number): { nodes: ShownNode[]; links: ShownLink[]; shared: number; fresh: number }
```

- **Figures:** versions, nodes stored, nodes if nothing were shared (calculated), characters stored against full copies (calculated), and the size of the exported file (measured on request).
- **Picture:** version A's tree and version B's, with shared nodes drawn once and outlined, and new ones filled. Subtrees without changes fold into *412 nodes, shared*. At most 60 nodes are drawn; folds open on click.
- Pointing at a node shows its text, or what it covers, and the version that made it.
- A and B are picked on the line map, as in compare.
- Linked from the editor's palette and from every page's header. With no documents, it shows the sample.

- [ ] **Write failing tests**
  - Property: `nodes` equals the size of a set built from every version's nodes; `magnify` keeps every text, parent and label.
  - Property: opening every fold shows each node of both trees exactly once, and shared nodes are the same objects in both.
  - One edit in 1 MB draws under 60 nodes and reports the rest as shared.
  - Journeys: figures grow after an edit in another tab and a reload; the document stays editable there; keyboard; a text list of the same facts for screen readers.
- [ ] **Implement, commit** `feat(web): show how versions share their nodes`

## Task 5: Docs pages

**Files:** create `pages/Docs.tsx`; test `numbers.test.ts`, `e2e/docs.spec.ts`.

- Three pages. **Architecture:** page, worker, storage, and why each runs where it does. **Algorithms:** path copying, structural diff, search, merge, word ages, hashing, each with a small example and its complexity. **Benchmarks:** what was measured, how, on what machine, and the limits.
- Written for the web, shorter than `LEARN.md`, linking to the full notes and the source on GitHub.

- [ ] **Write failing tests:** every number on the pages is in `BENCHMARKS.md`; headings are in order; every link leads somewhere; readable without JavaScript.
- [ ] **Implement, commit** `feat(web): add the documentation pages`

## Task 6: Offline

**Files:** create `offline/sw.ts`, `offline/register.ts`, `build/offline.ts`, `public/manifest.webmanifest`, icons; test `sw.test.ts`, `e2e/offline.spec.ts`.

**Produces:** `answer(request, files)`, the rule for each request, as a plain function.

- After the first visit, every file of the site is stored, under the name of that build. Built files come from the store; pages try the network first for 2 s, then the store.
- A new build is fetched in the background. Open tabs say *A new version is ready*, with **Reload**. Reload saves first, and is refused while something cannot be saved. Without a click, the new build starts when all tabs have closed.
- The app can be installed (manifest and icons).

- [ ] **Write failing tests:** visit `/` once, go offline, then open the landing page, the list and a document, write, reload, and find the writing; a new build shows the notice and an old tab keeps working until it is accepted; a failed save blocks the reload; old builds' files are removed.
- [ ] **Implement, commit** `feat(web): open without a connection`

## Task 7: Prove it

- [ ] **Lighthouse** on the production build, landing page, mobile and desktop, median of 5 runs each: performance, accessibility, best practices and SEO all at least 95. Reported for this machine, as a local measurement.
- [ ] **Size:** the landing page's first load at most 150 KB compressed, scripts, styles and fonts included, checked by a test. React (69 KB) and the main font (39 KB) are most of it. Today every page loads 229 KB of script alone.
- [ ] **Speed** of the editor, unchanged: the existing speed test, alternating with `main`.
- [ ] **Accessibility and screenshots:** every page, both themes, 1280, 768 and 360 px, reviewed by eye.
- [ ] **Planted bugs:** at least 15; every one must be caught.
- [ ] **Docs:** `LEARN.md` section with 5 interview questions, `DECISIONS.md`, `BENCHMARKS.md`, `README.md`.
- [ ] **One independent review** of the whole branch, then fixes, each with a test that failed first.
- [ ] **Stop** and show the result for approval. That completes Phase 5.
