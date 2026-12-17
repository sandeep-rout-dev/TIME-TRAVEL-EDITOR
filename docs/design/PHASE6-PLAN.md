# Phase 6 plan: benchmarks and proof

**Goal:** a fair, repeatable comparison of Rootline's engine with the two common ways to keep history, shown as charts on the site, and the three strongest numbers for a CV.

**Architecture:** one set of scripts in `packages/core/bench/compare/` replays the same writing through every method, each measurement in its own fresh process. Results go into one JSON file. `BENCHMARKS.md`, the charts and the site read that file, so no number is copied by hand.

**Stack:** as before. Charts are drawn by hand as SVG, with no chart library. No new dependency.

## What a quick trial showed

One run per cell, in Node, simple edits, other programs open. Not for publishing; it is here because it shapes the plan.

| | 100 KB, 10,000 versions | | 1 MB, 10,000 versions | |
|---|---:|---:|---:|---:|
| | Memory | Open a version | Memory | Open a version |
| Rootline | 24 MB | 0.09 ms | 28 MB | 0.6 ms |
| Full copies | 1,187 MB | 0.001 ms | 10 GB, cannot be built | – |
| List of changes | **1 MB** | 307 ms | about 1 MB | 4,483 ms |
| Changes, with a full copy every 100 | 13 MB | 6.7 ms | 100 MB | 35 ms |

**The honest story is a trade-off, not a clean win:**

- Against **full copies,** ours needs about 2% of the memory, and reads a version a little slower.
- Against **a list of changes,** ours needs more memory, not less, about 20 times as much here. In return an old version opens thousands of times faster.
- **Changes with regular copies** sit in between. On small documents they use less memory than ours; on large ones more.

Rootline is built for travelling quickly through a long history. The results will say where that is worth it, and where a simpler method is the better choice. Being able to explain this is worth more in an interview than a table with only wins.

## The four methods

| Method | What it is | Like |
|---|---|---|
| `ours` | The persistent rope, as shipped | |
| `copies` | A separate full string per version | Saving a new file each time |
| `changes` | The first text, then one change per version | A plain undo log |
| `changes100` | The same, with a full copy every 100 versions | How many real systems limit the replay |

All four handle branches: a version stores its parent, and a replay follows the parents. The comparisons are written with care, not as straw men: the fastest simple code, flat strings, and no work that could be skipped.

## Rules

- **Same work, same answer.** Every method must produce identical texts for every version it is asked for. The run stops if one differs.
- **No hidden sharing.** JavaScript can let two strings share memory behind the scenes. Copies are forced to be real, and a test proves it.
- **Fresh process per measurement,** 5 runs per cell, reported as median and range. The order of methods changes with every run, so a busy moment doesn't always hit the same one.
- **Limits are stated.** A cell that would need more than 4 GB is calculated and marked *calculated*. One that takes over 60 s is reported as *over 60 s*.
- **No cherry-picking.** Every cell is published, including those where ours is worse.
- The machine, versions, commands and date are stored with the results.

## Easy to miss

1. **The first runs of a program are slower** until JavaScript has optimised it. Each process warms up on other data first.
2. **Memory needs a full clean-up before it is read,** and must include text stored outside the normal heap.
3. **The laptop's speed changes** with heat, battery and background programs. Every run records a fixed small task; a run where that task is more than 25% off the median is repeated, and the repeat is noted.
4. **Versions picked at random favour nobody;** the newest version favours the list of changes if it is kept ready. Both are measured.

## Writing traces

- **Essay:** someone writes a real text of about 100 KB, with pauses, typing mistakes, corrections, rewritten sentences, moved paragraphs, and now and then a return to an old version to start a branch. The text is this project's own notes, so it is real prose with no licence questions.
- **Scattered:** random small edits all over the document. This is the worst case for sharing.

Both start from documents of 10 KB, 100 KB and 1 MB, and stop after 100, 1,000 and 10,000 versions.

---

## Task 1: The methods and the traces

**Files:** create `packages/core/bench/compare/methods.ts`, `traces.ts`, `essay.txt`; test `packages/core/test/compare.test.ts`.

**Produces:**

```ts
interface Method {
  name: string
  start(text: string): void
  edit(parent: number, change: TextChange): void      // makes the next version
  open(version: number): string
  compare(a: number, b: number): Change[]
  count(query: string): number[]                      // matches in every version
}
interface Trace { name: string; start: string; steps: { parent: number; change: TextChange }[] }
essayTrace(size: number, versions: number): Trace
scatteredTrace(size: number, versions: number): Trace
```

- [ ] **Write failing tests:** random traces give the same text for every version in all four methods, and the same counts; comparisons rebuild the second text; traces are the same on every run and contain branches; the essay trace ends with the essay's own sentences.
- [ ] **Implement, commit** `bench: add the methods to compare and the writing traces`

## Task 2: The runner

**Files:** create `bench/compare/run.ts`, `measure.ts`, `results.json`; test `compare.test.ts`.

Measured for each cell: memory for all versions, time per edit, time to open a random version and the newest one, time to compare two random versions, time to search all versions, and the size of the history as a file, plain and compressed.

- [ ] **Write failing tests:** copies take at least their full size in memory; a small run produces a complete, valid result file; a method that returns a wrong text stops the run; medians and ranges are right.
- [ ] **Implement, commit** `bench: measure every method in fresh processes`

## Task 3: In a real browser

**Files:** extend `apps/web/e2e/speed.spec.ts`, `bench/compare/`.

Phase 4 promised this one: how much space the browser really uses for the 1 MB document with 7,600 versions, how long saving takes, and how long opening takes, in Chrome.

- [ ] **Implement, commit** `bench: measure storage in Chrome`

## Task 4: The full run and the write-up

- [ ] Run everything on the laptop, plugged in, with other programs closed as far as possible. Expected to take up to an hour, in the background.
- [ ] `BENCHMARKS.md` gets a generated section with every table, how to repeat it, and what it means, including a paragraph *When a simpler method is better*.
- [ ] **The three numbers.** Each must hold in all 5 runs, name what it is compared with, and be explainable in one sentence. Offered with a fourth in reserve, for you to choose from.
- [ ] **Commit** `docs: record the comparison`

## Task 5: Charts on the site

**Files:** create `apps/web/src/charts/` (scales as plain functions, and the drawing), modify `pages/UnderTheHood.tsx`, `pages/Docs.tsx`, `pages/numbers.ts`, `pages/Landing.tsx`.

- **Memory** against the number of versions, and **time to open a version,** one line per method, on a scale where each step is ten times the last, and labelled so. Buttons switch the document's size.
- **The trade-off:** memory across, opening time up, one point per method. This is the chart that tells the story.
- On Under the hood (as the project asked) and on the benchmarks page. Calculated points are hollow and say so.
- Lines differ by shape of their marks as well as colour; every chart has its table beneath it, and works on phones, in both themes and without JavaScript.
- The limits listed on the docs page are updated: the comparison with full copies is then measured, not only calculated.

- [ ] **Write failing tests:** every point comes from `results.json`; scales are right at their ends and at zero; tables and charts show the same values; accessibility in both themes.
- [ ] **Implement, commit** `feat(web): show the comparison as charts`

## Task 6: Prove it

- [ ] **Planted bugs:** at least 12, including ones that would flatter our engine, such as a comparison method that does needless work. Every one must be caught.
- [ ] **Docs:** `LEARN.md` section (how to benchmark fairly, 5 interview questions), `DECISIONS.md`, `README.md`.
- [ ] **One independent review,** asked especially to look for unfairness in our favour.
- [ ] **Stop** and show the results for approval, with the three numbers to choose.
