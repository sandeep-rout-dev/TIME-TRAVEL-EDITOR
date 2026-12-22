# Benchmarks

## Phase 1: the rope alone

**Setup:** AMD Ryzen 7 8840HS, Windows 11, Node 26.14.0. 5,000 one-character edits, one in ten a backspace. Each cell is the median of 5 fresh processes. Timings vary noticeably between runs on this laptop, so read trends, not decimals; memory is stable. Run it with `npm run bench -w @rootline/core`.

- **words**: typing in the middle of the document, one saved version per 6 keystrokes. Closest to the real app.
- **typing**: the same, but every keystroke is saved. Worst case for origin data.
- **random**: every keystroke at a random position, all saved.

### What we learned

1. **Leaf size 256 chosen.** In *words* mode on 1 MB, 128 saves about 12% memory but doubles the time to read the whole document; 512 costs about 29% more memory per version.
2. **At 256, a word-level version of a 1 MB document costs about 2.2 KB**, and one keystroke takes about 3 µs. A full copy of that document would be about 1 MB (calculated, not yet benchmarked).
3. **Our Phase 0 estimate (1–2 KB) was too low** when every keystroke is saved: about 4.4 KB at leaf 256. Cause, found by switching origin data off: per-character origins. With leaf 512, memory fell from 7,312 to 1,650 bytes per version without them. Saving per word makes most of that cost disappear.

Not measured yet: snapshots, delta logs and CodeMirror `Text` (Phase 6).


### words

| Document | Leaf max | µs/edit | Bytes/version | µs/charAt | ms/toString | Height |
|---|---:|---:|---:|---:|---:|---:|
| 1 KB | 64 | 1.88 | 1101 | 0.185 | 0.04 | 7 |
| 1 KB | 128 | 1.74 | 1171 | 0.173 | 0.03 | 6 |
| 1 KB | 256 | 2.75 | 1434 | 0.156 | 0.03 | 5 |
| 1 KB | 512 | 4.65 | 2068 | 0.135 | 0.01 | 4 |
| 1 KB | 1024 | 6.42 | 3453 | 0.153 | 0.02 | 3 |
| 1 KB | 2048 | 10.84 | 6005 | 0.143 | 0.01 | 2 |
| 100 KB | 64 | 1.97 | 1653 | 0.401 | 0.31 | 12 |
| 100 KB | 128 | 2.35 | 1699 | 0.298 | 0.17 | 11 |
| 100 KB | 256 | 3.12 | 1989 | 0.245 | 0.10 | 10 |
| 100 KB | 512 | 4.91 | 2604 | 0.251 | 0.07 | 9 |
| 100 KB | 1024 | 6.53 | 3938 | 0.205 | 0.08 | 8 |
| 100 KB | 2048 | 11.61 | 6140 | 0.196 | 0.06 | 7 |
| 1 MB | 64 | 1.67 | 1956 | 1.444 | 3.86 | 15 |
| 1 MB | 128 | 2.46 | 1941 | 0.888 | 2.09 | 14 |
| 1 MB | 256 | 3.17 | 2201 | 0.657 | 1.08 | 13 |
| 1 MB | 512 | 7.01 | 2844 | 0.651 | 1.07 | 12 |
| 1 MB | 1024 | 8.80 | 4171 | 0.464 | 0.59 | 11 |
| 1 MB | 2048 | 10.64 | 6804 | 0.378 | 0.41 | 10 |

### typing

| Document | Leaf max | µs/edit | Bytes/version | µs/charAt | ms/toString | Height |
|---|---:|---:|---:|---:|---:|---:|
| 1 KB | 64 | 3.07 | 1627 | 0.195 | 0.07 | 7 |
| 1 KB | 128 | 5.97 | 2339 | 0.199 | 0.04 | 6 |
| 1 KB | 256 | 9.85 | 3786 | 0.177 | 0.01 | 5 |
| 1 KB | 512 | 11.50 | 6698 | 0.157 | 0.02 | 4 |
| 1 KB | 1024 | 19.57 | 11799 | 0.120 | 0.02 | 3 |
| 1 KB | 2048 | 38.26 | 21905 | 0.134 | 0.02 | 2 |
| 100 KB | 64 | 3.60 | 2076 | 0.360 | 0.40 | 12 |
| 100 KB | 128 | 5.24 | 2782 | 0.351 | 0.22 | 11 |
| 100 KB | 256 | 11.68 | 4235 | 0.225 | 0.16 | 10 |
| 100 KB | 512 | 14.03 | 7078 | 0.258 | 0.08 | 9 |
| 100 KB | 1024 | 23.60 | 12721 | 0.219 | 0.05 | 8 |
| 100 KB | 2048 | 32.59 | 20597 | 0.230 | 0.05 | 7 |
| 1 MB | 64 | 3.24 | 2342 | 1.182 | 4.97 | 15 |
| 1 MB | 128 | 4.57 | 2987 | 1.471 | 2.39 | 14 |
| 1 MB | 256 | 7.59 | 4434 | 0.593 | 1.20 | 13 |
| 1 MB | 512 | 13.27 | 7312 | 0.529 | 0.93 | 12 |
| 1 MB | 1024 | 17.55 | 12802 | 0.342 | 0.75 | 11 |
| 1 MB | 2048 | 31.95 | 23851 | 0.280 | 0.61 | 10 |

### random

| Document | Leaf max | µs/edit | Bytes/version | µs/charAt | ms/toString | Height |
|---|---:|---:|---:|---:|---:|---:|
| 1 KB | 64 | 3.56 | 1727 | 0.166 | 0.05 | 8 |
| 1 KB | 128 | 5.95 | 2534 | 0.137 | 0.04 | 7 |
| 1 KB | 256 | 9.20 | 4152 | 0.123 | 0.02 | 6 |
| 1 KB | 512 | 17.38 | 7764 | 0.134 | 0.01 | 4 |
| 1 KB | 1024 | 28.39 | 14304 | 0.125 | 0.03 | 3 |
| 1 KB | 2048 | 56.77 | 28595 | 0.102 | 0.01 | 2 |
| 100 KB | 64 | 4.23 | 1709 | 0.402 | 0.73 | 14 |
| 100 KB | 128 | 2.99 | 1536 | 0.282 | 0.47 | 12 |
| 100 KB | 256 | 2.76 | 1532 | 0.250 | 0.24 | 11 |
| 100 KB | 512 | 3.60 | 1773 | 0.227 | 0.14 | 10 |
| 100 KB | 1024 | 3.26 | 2378 | 0.239 | 0.19 | 9 |
| 100 KB | 2048 | 5.84 | 3575 | 0.200 | 0.05 | 7 |
| 1 MB | 64 | 9.34 | 2540 | 1.178 | 8.40 | 17 |
| 1 MB | 128 | 6.83 | 2355 | 0.947 | 5.39 | 16 |
| 1 MB | 256 | 6.83 | 2178 | 0.751 | 3.26 | 15 |
| 1 MB | 512 | 5.21 | 2094 | 0.440 | 1.56 | 14 |
| 1 MB | 1024 | 4.35 | 2257 | 0.433 | 1.02 | 13 |
| 1 MB | 2048 | 4.06 | 2870 | 0.306 | 0.74 | 11 |

## Phase 2: version history

**Setup:** same machine. `node --expose-gc packages/core/bench/history.ts <bytes> 60000` simulates 60,000 keystrokes of writing:

- 80–200 ms between keys, with occasional 3 s pauses
- a backspace on 1 key in 25
- a click elsewhere on 1 key in 300
- a jump to a random old version, then writing a new branch, on 1 key in 2,000

The result: 15,377 versions (3.9 keystrokes each), 27 branches and a deepest branch of 3,224 versions. Ranges are from 3 runs.

| | 100 KB document | 1 MB document |
|---|---:|---:|
| Time per keystroke, coalescing included | 5.1–5.8 µs | 3.7–5.7 µs |
| Memory per version | 2.5 KB | 2.7 KB |
| Open any version (`checkout`) | 0.4–0.7 µs | 0.5–0.6 µs |
| Common ancestor, binary lifting | 2.6–4.1 µs | 2.2–3.3 µs |
| Common ancestor, walking parents | – | 47–99 µs |
| Read a whole version as a string | 0.07–0.1 ms | 1.1–1.2 ms |

**Takeaways:**

- **Opening a version stays under 1 µs** whatever the document size. That is the root-pointer design paying off.
- **Rendering the text is the real cost of a jump** (about 1 ms for 1 MB), as Phase 0 predicted. Phase 3's diff should let the editor apply only the changes.
- **Memory:** 15,377 versions of a 1 MB document take about 41 MB, against about 15 GB for full copies (calculated).
- **Binary lifting** finds a common ancestor about 20× faster than walking parent pointers at this depth.

## Phase 3: diff, search, merge and blame

**Setup:** same machine. `node --expose-gc packages/core/bench/phase3.ts 1000000 30000` uses the Phase 2 simulated writer on a 1 MB document: 7,652 versions and 15 branches. Ranges are from 3 runs; edit counts are exact and identical across runs.

**Diff, compared with Myers on the full text** (both character level):

| Pair of versions | Structural diff | Myers, full text | Speed-up | Total edits found |
|---|---:|---:|---:|---|
| Parent → child, 200 random versions | 0.10–0.14 ms | 1.9–3.1 ms | about 19–26× | 776 vs 776 (identical) |
| Random pairs, often on different branches (40) | 2.3–3.5 ms | 317–558 ms | about 140–160× | 67,092 vs 66,546 on the 24 pairs Myers finished (0.8% more) |

Notes:

- Myers gave up on 16 of the 40 random pairs at its 5,000-edit cap. Structural diff answered all 40.
- A parent → child diff visits **48 rope nodes on average**, out of about 8,000 in a 1 MB rope.

**Search through time, over every version:**

| Query | Incremental | Scanning each version in full | Speed-up |
|---|---:|---:|---:|
| `quick brown` | 39–57 ms | 11.8–13.5 s | about 220–300× |
| `rope tree` | 30–60 ms | 11.9–13.3 s | about 220–430× |

The benchmark checks that both methods give identical counts for every version.

**Merge and blame:**

- Planning a merge between two branch tips: about 9 ms.
- Blaming a whole 1 MB version (2,432 spans): 0.5–0.8 ms. This was 38 ms before a fix: building the result copied the whole array once per leaf, which is quadratic.

## Phase 4: saving and loading

**Setup:** same machine. `node --expose-gc packages/core/bench/persist.ts 1000000 30000` uses the simulated writer on a 1 MB document: 7,619 versions. Ranges are from 2 runs. The codec is timed directly. IndexedDB is an in-memory fake in Node, so the "fake IndexedDB" row is not a browser number; Phase 6 measures in a real browser.

| | Result |
|---|---:|
| Nodes stored, all versions | 102,608 |
| Stored size, all versions | **12.6 MB** |
| Full copies of every version (calculated) | 7,619 MB |
| Export file / gzipped | 13.3 MB / **2.3 MB** |
| Autosave after 10 keystrokes | **0.32–0.39 ms**, 41 nodes written |
| Save through the store (fake IndexedDB) | 0.8–1.0 ms |
| First full save (collect) | 270–290 ms |
| Load with full validation (hashes, balance, stamps) | **620–630 ms** |
| Export / import | 345–380 ms / 690–800 ms |

**Takeaways:**

- **Structural sharing carries through to disk.** All history is stored in about 12.6 MB: 1.7 KB per version, against 1 MB per version for full copies.
- **Autosave is cheap,** because it writes only the new nodes.
- **Loading is not instant for long histories:** about 0.6 s for 7,619 versions of a 1 MB document, because every node is hash-checked and rebuilt. Options for Phase 5: load in a Web Worker so the page stays responsive, or load the current version first and the rest in the background.

## Phase 5, part 1: the editor in a real browser

**Setup:** same machine, installed Chrome, production build. `cd apps/web && npx playwright test speed --workers=1` imports a 1 MB document with 7,600 versions on 199 lines, then records every task on the page's main thread. Ranges are from 4 runs, each checked to have really moved through history. A frame at 60 fps lasts 16.7 ms.

| | Longest single task on the page |
|---|---:|
| Typing 56 keystrokes, map open | **7.7–13.5 ms** |
| Dragging through history, neighbouring versions | **3.3–5.3 ms** |
| Opening the document | 17.8–31.1 ms |
| Jumps between distant versions, whole history on the map | 37.0–52.4 ms |

| Opening | Time |
|---|---:|
| Text can be read | 2.1–2.4 s |
| Text can be edited | 2.7–3.0 s |

**Takeaways:**

- **Typing and dragging meet the target** of no task over 16 ms in all 4 runs. One of 4 earlier runs had a single 22.6 ms step while typing, so an occasional dropped frame is possible.
- **Opening never blocks the page for 50 ms,** because validation runs in a worker and the history is rebuilt in short slices.
- **The early text helps less than planned for very long histories:** it arrives only about 0.5 s before editing unlocks, because reading the records from IndexedDB takes most of the time. Storing the newest text separately would fix this, at the cost of writing it on every save.
- **A distant jump can miss two or three frames.** That is the diff plus the editor redrawing.

## Phase 5, part 2: compare, search, word ages and merge in a real browser

**Setup:** as for part 1, same document and command. Ranges are from 4 runs in a row. The machine was slower than during part 1: `main`, measured in turn with this branch, showed the same slowdown.

| | Longest single task on the page |
|---|---:|
| Typing, word ages on | **7.0–13.6 ms** |
| Typing, word ages and a search on | **7.5–15.3 ms** |
| Dragging, word ages on | **5.8–8.1 ms** |
| Dragging, word ages and a search on | **4.5–7.8 ms** |
| A first search of all 7,600 versions | 4.3–5.1 ms |
| Moving one end of a comparison to its neighbour | 6.3–11.0 ms |
| Moving it to the other end of its line | 7.1–12.1 ms |

Again in these runs, with the new features off: typing 11.3–17.6 ms (one step in 4 runs over 16 ms), dragging 4.7–9.3 ms, opening 23.7–31.0 ms, distant jumps 59.4–72.8 ms, text readable after 3.1–4.2 s.

Two more runs after the review's fixes stayed under 16 ms with every time feature on (at most 15.6 ms). With them off, one of the two had two dragging steps of 21.3 and 22.3 ms. `main` also went over on the same evening, with typing steps up to 24.3 ms, so an occasional dropped frame is possible on this machine.

**In Node,** 1 MB and 7,601 versions with edits scattered over the whole text, 2 runs, other programs open:

| | Median | Worst |
|---|---:|---:|
| Compare two random versions, by word (200 pairs) | 11–13 ms | 40–45 ms |
| Plan a merge (380 pairs of branches) | 18–20 ms | 45–74 ms |
| Ages of 6,000 characters (500 places, 1 run) | 0.01 ms | 0.2 ms |

**Placing equal insertions alike** did not change these times beyond noise; the earlier code was measured in turn. Of 2,692 random pairs of versions, 404 comparisons were longer than needed before and 52 after. All rebuild the right text.

**Takeaway:** every time feature kept typing and dragging inside one frame in all 6 runs. Comparing two distant versions whose edits are spread over a long text can miss two or three frames.

## Phase 5, part 3: the start page

**Lighthouse,** built site served from this machine, median of 5 runs: `npm run lighthouse -w @rootline/web`. Lighthouse simulates a slow phone and a fast computer. These are not measurements of a live site.

| | Phone | Computer |
|---|---:|---:|
| Performance | **100** (99–100) | **100** |
| Accessibility | 100 | 100 |
| Best practices | 100 | 100 |
| SEO | 100 | 100 |
| First text visible | 0.76 s | 0.21 s |
| Largest element visible | 0.76 s | 0.61 s |
| Layout shift | 0 | 0 |

**First load of the start page:** 146.0 KB compressed (script 80 KB, fonts 53 KB, page, styles and icon 12 KB). The limit in the tests is 150 KB. Before, every page loaded 229 KB of script. The live demo loads the editor later, when a visitor reaches it.

**Under the hood,** in Node: choosing and laying out the trees of two versions of a 1 MB document takes 10.6 ms (median of 43 pairs), 24.4 ms at worst.

**The editor's speed has not changed.** Two runs each, in turn with `main`, longest single task: typing 7.9–12.1 ms on `main` and 10.3–13.8 ms here; dragging 3.7–4.4 and 6.2–6.5 ms; typing with word ages and a search on 5.7–18.4 and 9.1–20.3 ms. One run of each had a step over 16 ms.

## Phase 6: beside simpler methods

Four ways to keep every version replay the same writing: Rootline, a full copy of every version, a list of changes, and a list of changes with a full copy every 100 versions. The run stops if two of them ever give different texts or search results.

**How it is measured.** Every measurement runs in a fresh Node process, five times per cell, with the order of the methods shuffled each time. Tables show the median, with the lowest and highest in brackets. A measurement starts only when other programs use less than 20% of the processor and at least 3 GB of memory is free. It is thrown away and repeated if that is no longer true when it ends. What would need more than 4 GB is calculated and says so.

**The writing.** One trace types sentences from this project's own notes (38 KB, used in turn when a longer text is needed), with typing mistakes, rewrites and branches. The other makes small edits all over the text, the worst case for sharing.

**To repeat it:** `npm run compare -w @rootline/core`, then `node packages/core/bench/compare/report.ts`.

<!-- comparison: made by bench/compare/report.ts -->

The full run has not finished yet.

<!-- end of comparison -->
