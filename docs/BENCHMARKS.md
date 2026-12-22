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
| Stored size, all versions (our own records, added up) | **12.6 MB** |
| Full copies of every version (calculated) | 7,619 MB |
| Export file / gzipped | 13.3 MB / **2.3 MB** |
| Autosave after 10 keystrokes | **0.32–0.39 ms**, 41 nodes written |
| Save through the store (fake IndexedDB) | 0.8–1.0 ms |
| First full save (collect) | 270–290 ms |
| Load with full validation (hashes, balance, stamps) | **620–630 ms** |
| Export / import | 345–380 ms / 690–800 ms |

**Takeaways:**

- **Structural sharing carries through to disk.** Our records add up to about 12.6 MB: 1.7 KB per version, against 1 MB per version for full copies. **Chrome needs more to keep them:** 31.7 MB, measured in Phase 6.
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

**What was corrected on the way.** Two earlier full runs were thrown away. Their memory readings were too low, because Node freed some of its own code during long builds. And in the first, three things favoured Rootline: a slow way of forcing real copies, a list of changes that searched every text from the start, and a few arrows and emoji in the sample, which make JavaScript keep two bytes for every letter of a full copy. Each has a test now.

### What it shows

Medians for someone writing in a 1 MB text, 10,000 versions:

| | Rootline | List of changes | Changes + copy every 100 | Full copies |
|---|---:|---:|---:|---:|
| Memory | 26.3 MB | **3.2 MB** | 106 MB | 10 GB (calculated) |
| Open a random version | **0.37 ms** | 1 s | 10.4 ms | – |
| Compare two random versions | **10.7 ms** | 2.3 s | 218 ms | – |
| Search every version | **36.2 ms** | 2.9 s | 3.2 s | – |
| History as a file | 16.4 MB | **1.4 MB** | 105 MB | – |

- **Rootline reaches any moment of a long text quickly without paying for full copies.** That is what it is for.
- **It rarely uses the least space.** A list of changes takes less memory in every case but one kind (1 MB with only 100 versions), and always makes the smallest file.
- **Its lead depends on the length of the text.** The other methods have to handle the whole text again, Rootline only the pieces that changed. With a short text there is little to save.

### When a simpler method is better

- **Short texts.** At 10 KB and 10,000 versions, changes with a copy every 100 use a sixth of Rootline's memory (3.7 MB against 22.1 MB) and still open any version in 0.086 ms. Nobody would notice the difference.
- **Up to 100 KB, if memory matters most.** The same method uses about half of Rootline's memory there. It opens versions ten times slower, but still in under half a millisecond.
- **When old versions are rarely opened.** A list of changes is the smallest in memory and as a file: at 1 MB and 10,000 versions, 8 times less memory and a file 12 times smaller.
- **Few versions.** Full copies open any version at once, and a hundred copies of 10 KB take 1 MB.
- **The newest version.** All three simpler methods have its text ready. Rootline puts it together, in up to about half a millisecond at 1 MB.
- **Edits all over a short text.** At 10 KB, Rootline compares two distant versions no faster than the others.

### Limits of this comparison

- One laptop, one JavaScript engine, simulated writing.
- The simpler methods are our own versions of them. A product would tune them further, for example by joining neighbouring changes or by keeping recently opened texts.
- A method holds only what it needs for these tasks. Rootline also keeps who wrote each letter and a checksum of every piece, which costs space the others don't spend.

### In Chrome

`cd apps/web && npx playwright test storage --workers=1`, a 1 MB document with 7,600 versions, 4 runs:

| | Result |
|---|---:|
| Space Chrome uses for it | 31.7 MB |
| Full copies of every version (calculated) | 7.6 GB |
| Whole history as a compressed file | 2.2 MB |
| Saving after a typed word, until the storage worker answers (100 saves) | 1.3–1.5 ms |
| Slowest of those saves | 185 ms |
| Loading the page until the text can be read (20 loads) | 2.4–2.8 s |
| Slowest of those loads | 6.9 s |

The ranges are the medians of the 4 runs. Two saves of 100 took longer than 5 ms. Saving runs in a worker, so a slow one doesn't hold up typing.

### Every result

**To repeat it:** `npm run compare -w @rootline/core`, then `node packages/core/bench/compare/report.ts`.

<!-- comparison: made by bench/compare/report.ts -->

#### Memory for all versions

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 223 KB (220 KB to 226 KB) | 1.1 MB | 60.4 KB (60.3 KB to 60.4 KB) | 60.3 KB (60.3 KB to 60.4 KB) |
| Someone writing | 10 KB | 1,000 | 2.1 MB | 12 MB | 180 KB (168 KB to 180 KB) | 288 KB (276 KB to 288 KB) |
| Someone writing | 10 KB | 10,000 | 22.1 MB | 242 MB | 1.2 MB | 3.7 MB |
| Someone writing | 100 KB | 100 | 385 KB (385 KB to 388 KB) | 10.1 MB | 251 KB (240 KB to 251 KB) | 251 KB |
| Someone writing | 100 KB | 1,000 | 2.5 MB | 102 MB | 359 KB (358 KB to 359 KB) | 1.3 MB |
| Someone writing | 100 KB | 10,000 | 23.1 MB | 1.1 GB | 1.4 MB | 12.9 MB |
| Someone writing | 1 MB | 100 | 1.8 MB | 100 MB | 2.1 MB | 2.1 MB |
| Someone writing | 1 MB | 1,000 | 4.1 MB | 1 GB | 2.2 MB | 11.2 MB |
| Someone writing | 1 MB | 10,000 | 26.3 MB (26.2 MB to 26.3 MB) | 10 GB (calculated) | 3.2 MB | 106 MB |
| Small edits all over the text | 10 KB | 100 | 250 KB (250 KB to 251 KB) | 1 MB | 59.1 KB | 59.1 KB |
| Small edits all over the text | 10 KB | 1,000 | 2.1 MB | 10.9 MB | 167 KB | 266 KB (254 KB to 267 KB) |
| Small edits all over the text | 10 KB | 10,000 | 26 MB | 160 MB | 1.1 MB | 2.8 MB |
| Small edits all over the text | 100 KB | 100 | 439 KB (433 KB to 439 KB) | 10 MB | 239 KB | 250 KB |
| Small edits all over the text | 100 KB | 1,000 | 2.6 MB | 101 MB | 347 KB | 1.3 MB (1.2 MB to 1.3 MB) |
| Small edits all over the text | 100 KB | 10,000 | 22.7 MB (22.6 MB to 22.7 MB) | 1.1 GB | 1.3 MB | 12.1 MB |
| Small edits all over the text | 1 MB | 100 | 1.9 MB | 100 MB | 2 MB | 2 MB |
| Small edits all over the text | 1 MB | 1,000 | 4.6 MB | 1 GB | 2.1 MB | 11.2 MB (11.1 MB to 11.2 MB) |
| Small edits all over the text | 1 MB | 10,000 | 29.2 MB | 10 GB (calculated) | 3.1 MB | 106 MB |

#### Time to open a random version

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 2.4 µs (2.3 µs to 3.2 µs) | 0.2 µs | 0.035 ms (0.03 ms to 0.042 ms) | 0.035 ms (0.032 ms to 0.047 ms) |
| Someone writing | 10 KB | 1,000 | 3.4 µs (3.4 µs to 3.5 µs) | 0.2 µs | 0.38 ms (0.36 ms to 0.48 ms) | 0.05 ms (0.048 ms to 0.062 ms) |
| Someone writing | 10 KB | 10,000 | 9.2 µs (8.8 µs to 9.6 µs) | 0.2 µs | 5.3 ms (5.1 ms to 5.4 ms) | 0.086 ms (0.085 ms to 0.09 ms) |
| Someone writing | 100 KB | 100 | 0.024 ms (0.023 ms to 0.029 ms) | 0.2 µs | 0.18 ms (0.17 ms to 0.2 ms) | 0.17 ms (0.16 ms to 0.18 ms) |
| Someone writing | 100 KB | 1,000 | 0.047 ms (0.025 ms to 0.053 ms) | 0.2 µs | 3.6 ms (3.5 ms to 3.6 ms) | 0.33 ms (0.32 ms to 0.33 ms) |
| Someone writing | 100 KB | 10,000 | 0.045 ms (0.042 ms to 0.046 ms) | 0.3 µs (0.3 µs to 0.4 µs) | 28.5 ms (27.9 ms to 29.1 ms) | 0.43 ms (0.43 ms to 0.48 ms) |
| Someone writing | 1 MB | 100 | 0.24 ms (0.22 ms to 0.28 ms) | 0.2 µs | 5.4 ms (5 ms to 5.5 ms) | 5.5 ms (5.4 ms to 7 ms) |
| Someone writing | 1 MB | 1,000 | 0.3 ms (0.27 ms to 0.33 ms) | 0.2 µs | 87.1 ms (77.5 ms to 92.1 ms) | 9.1 ms (8.4 ms to 10.4 ms) |
| Someone writing | 1 MB | 10,000 | 0.37 ms (0.36 ms to 0.38 ms) | – | 1 s (757 ms to 1.3 s) | 10.4 ms (9.5 ms to 10.9 ms) |
| Small edits all over the text | 10 KB | 100 | 3 µs (2.9 µs to 3.2 µs) | 0.2 µs | 0.047 ms (0.042 ms to 0.055 ms) | 0.046 ms (0.043 ms to 0.05 ms) |
| Small edits all over the text | 10 KB | 1,000 | 3.8 µs (3.7 µs to 8.1 µs) | 0.2 µs | 0.4 ms (0.38 ms to 0.51 ms) | 0.05 ms (0.046 ms to 0.053 ms) |
| Small edits all over the text | 10 KB | 10,000 | 0.01 ms | 0.2 µs (0.2 µs to 0.3 µs) | 3.3 ms (3.3 ms to 3.6 ms) | 0.082 ms (0.075 ms to 0.096 ms) |
| Small edits all over the text | 100 KB | 100 | 0.025 ms (0.025 ms to 0.042 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.32 ms (0.29 ms to 0.36 ms) | 0.32 ms (0.3 ms to 0.36 ms) |
| Small edits all over the text | 100 KB | 1,000 | 0.06 ms (0.058 ms to 0.065 ms) | 0.2 µs | 3.7 ms (3.7 ms to 3.9 ms) | 0.32 ms (0.29 ms to 0.34 ms) |
| Small edits all over the text | 100 KB | 10,000 | 0.083 ms (0.071 ms to 0.085 ms) | 0.3 µs | 21.2 ms (21.1 ms to 21.9 ms) | 0.44 ms (0.44 ms to 0.45 ms) |
| Small edits all over the text | 1 MB | 100 | 0.28 ms (0.23 ms to 0.32 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 6 ms (5.7 ms to 6.4 ms) | 6.1 ms (6 ms to 6.2 ms) |
| Small edits all over the text | 1 MB | 1,000 | 0.36 ms (0.34 ms to 0.37 ms) | 0.2 µs | 68 ms (66.3 ms to 70.6 ms) | 6.4 ms (6.2 ms to 7 ms) |
| Small edits all over the text | 1 MB | 10,000 | 0.6 ms (0.59 ms to 0.61 ms) | – | 727 ms (683 ms to 764 ms) | 8 ms (7.7 ms to 8.2 ms) |

#### Time to open the newest version

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 2.6 µs (2.4 µs to 3.1 µs) | 0.1 µs | 0.1 µs | 0.1 µs |
| Someone writing | 10 KB | 1,000 | 3.6 µs (3.6 µs to 3.7 µs) | 0.1 µs (0.1 µs to 0.2 µs) | 0.1 µs | 0.1 µs (0.1 µs to 0.8 µs) |
| Someone writing | 10 KB | 10,000 | 9.9 µs (9.5 µs to 0.01 ms) | 0.1 µs | 0.1 µs | 0.1 µs |
| Someone writing | 100 KB | 100 | 0.022 ms (0.022 ms to 0.023 ms) | 0.1 µs | 0.1 µs | 0.1 µs |
| Someone writing | 100 KB | 1,000 | 0.028 ms (0.025 ms to 0.036 ms) | 0.1 µs (0.1 µs to 0.3 µs) | 0.1 µs | 0.1 µs |
| Someone writing | 100 KB | 10,000 | 0.072 ms (0.071 ms to 0.079 ms) | 0.3 µs (0.3 µs to 0.4 µs) | 0.1 µs (0 µs to 0.1 µs) | 0.1 µs |
| Someone writing | 1 MB | 100 | 0.28 ms (0.24 ms to 0.28 ms) | 0.1 µs (0.1 µs to 0.2 µs) | 0.1 µs | 0.1 µs |
| Someone writing | 1 MB | 1,000 | 0.32 ms (0.3 ms to 0.35 ms) | 0.1 µs | 0.2 µs | 0.1 µs |
| Someone writing | 1 MB | 10,000 | 0.4 ms (0.38 ms to 0.43 ms) | – | 0.2 µs | 0.1 µs |
| Small edits all over the text | 10 KB | 100 | 3 µs (3 µs to 3.1 µs) | 0.1 µs (0.1 µs to 0.2 µs) | 0.1 µs | 0.1 µs |
| Small edits all over the text | 10 KB | 1,000 | 3.2 µs (3.1 µs to 3.3 µs) | 0.1 µs (0.1 µs to 0.2 µs) | 0.1 µs | 0.1 µs |
| Small edits all over the text | 10 KB | 10,000 | 5.5 µs (5.5 µs to 5.6 µs) | 0.1 µs | 0.1 µs | 0.1 µs |
| Small edits all over the text | 100 KB | 100 | 0.025 ms (0.025 ms to 0.032 ms) | 0.1 µs (0.1 µs to 0.2 µs) | 0.1 µs | 0.1 µs |
| Small edits all over the text | 100 KB | 1,000 | 0.032 ms (0.031 ms to 0.035 ms) | 0.1 µs | 0.1 µs | 0.1 µs |
| Small edits all over the text | 100 KB | 10,000 | 0.04 ms (0.036 ms to 0.052 ms) | 0.3 µs (0.2 µs to 0.4 µs) | 0.1 µs | 0.1 µs |
| Small edits all over the text | 1 MB | 100 | 0.28 ms (0.24 ms to 0.3 ms) | 0.1 µs (0.1 µs to 0.3 µs) | 0.1 µs | 0.1 µs |
| Small edits all over the text | 1 MB | 1,000 | 0.36 ms (0.35 ms to 0.37 ms) | 0.1 µs (0.1 µs to 0.3 µs) | 0.2 µs (0.1 µs to 0.2 µs) | 0.1 µs |
| Small edits all over the text | 1 MB | 10,000 | 0.5 ms (0.49 ms to 0.53 ms) | – | 0.2 µs | 0.1 µs |

#### Time per edit

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 6 µs (5.8 µs to 0.012 ms) | 2.1 µs (2.1 µs to 2.5 µs) | 2.6 µs (2.6 µs to 5.8 µs) | 2.8 µs (2.4 µs to 4.5 µs) |
| Someone writing | 10 KB | 1,000 | 4.9 µs (4.8 µs to 5.1 µs) | 9.4 µs (9.2 µs to 9.8 µs) | 5 µs (4.9 µs to 5.5 µs) | 4.8 µs (4.7 µs to 5.6 µs) |
| Someone writing | 10 KB | 10,000 | 6.3 µs (6.3 µs to 6.5 µs) | 0.015 ms (0.015 ms to 0.016 ms) | 0.018 ms | 5.2 µs (5.1 µs to 5.2 µs) |
| Someone writing | 100 KB | 100 | 6.9 µs (6.7 µs to 8.4 µs) | 0.11 ms (0.09 ms to 0.17 ms) | 0.035 ms (0.032 ms to 0.036 ms) | 0.032 ms (0.031 ms to 0.034 ms) |
| Someone writing | 100 KB | 1,000 | 5 µs (4.9 µs to 7.7 µs) | 0.068 ms (0.067 ms to 0.083 ms) | 0.02 ms (0.02 ms to 0.024 ms) | 0.02 ms (0.019 ms to 0.023 ms) |
| Someone writing | 100 KB | 10,000 | 6.3 µs (6.3 µs to 6.7 µs) | 0.066 ms (0.064 ms to 0.068 ms) | 0.094 ms (0.094 ms to 0.1 ms) | 0.021 ms (0.02 ms to 0.023 ms) |
| Someone writing | 1 MB | 100 | 0.015 ms (0.015 ms to 0.017 ms) | 0.36 ms (0.36 ms to 0.38 ms) | 0.21 ms (0.21 ms to 0.24 ms) | 0.21 ms (0.21 ms to 0.35 ms) |
| Someone writing | 1 MB | 1,000 | 8.2 µs (8.1 µs to 0.011 ms) | 0.36 ms (0.35 ms to 0.37 ms) | 0.28 ms (0.26 ms to 0.35 ms) | 0.26 ms (0.25 ms to 0.27 ms) |
| Someone writing | 1 MB | 10,000 | 6.8 µs (6.7 µs to 7.6 µs) | – | 2.9 ms (2.5 ms to 3 ms) | 0.56 ms (0.55 ms to 0.63 ms) |
| Small edits all over the text | 10 KB | 100 | 0.011 ms (6.3 µs to 0.011 ms) | 2.1 µs (2 µs to 2.5 µs) | 2.3 µs (2.2 µs to 2.5 µs) | 2.3 µs (2.1 µs to 2.5 µs) |
| Small edits all over the text | 10 KB | 1,000 | 4.7 µs (4.3 µs to 4.9 µs) | 9.3 µs (9 µs to 0.011 ms) | 6.2 µs (5.6 µs to 8.1 µs) | 4.9 µs (4.6 µs to 5.4 µs) |
| Small edits all over the text | 10 KB | 10,000 | 6.8 µs (6.6 µs to 7 µs) | 0.011 ms | 0.019 ms (0.019 ms to 0.02 ms) | 4.9 µs (4.2 µs to 5.5 µs) |
| Small edits all over the text | 100 KB | 100 | 8.5 µs (8 µs to 0.01 ms) | 0.073 ms (0.071 ms to 0.079 ms) | 0.038 ms (0.036 ms to 0.058 ms) | 0.04 ms (0.039 ms to 0.051 ms) |
| Small edits all over the text | 100 KB | 1,000 | 6.9 µs (6.8 µs to 7.2 µs) | 0.068 ms (0.067 ms to 0.071 ms) | 0.026 ms (0.023 ms to 0.029 ms) | 0.021 ms (0.02 ms to 0.021 ms) |
| Small edits all over the text | 100 KB | 10,000 | 6 µs (5.8 µs to 6.5 µs) | 0.064 ms (0.062 ms to 0.065 ms) | 0.12 ms (0.11 ms to 0.12 ms) | 0.02 ms (0.019 ms to 0.023 ms) |
| Small edits all over the text | 1 MB | 100 | 0.019 ms (0.017 ms to 0.021 ms) | 0.35 ms (0.34 ms to 0.38 ms) | 0.28 ms (0.27 ms to 0.28 ms) | 0.3 ms (0.28 ms to 0.34 ms) |
| Small edits all over the text | 1 MB | 1,000 | 0.012 ms (10 µs to 0.015 ms) | 0.33 ms | 0.29 ms (0.28 ms to 0.32 ms) | 0.2 ms (0.2 ms to 0.22 ms) |
| Small edits all over the text | 1 MB | 10,000 | 8.5 µs (8.4 µs to 8.6 µs) | – | 2.7 ms (2.6 ms to 2.8 ms) | 0.47 ms (0.46 ms to 0.49 ms) |

#### Time to compare two random versions

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 0.14 ms (0.13 ms to 0.16 ms) | 0.5 ms (0.44 ms to 0.57 ms) | 0.44 ms (0.42 ms to 0.49 ms) | 0.47 ms (0.46 ms to 0.54 ms) |
| Someone writing | 10 KB | 1,000 | 2.4 ms (2.3 ms to 2.4 ms) | 11.6 ms (11.3 ms to 11.7 ms) | 14.2 ms (13.3 ms to 14.8 ms) | 15.5 ms (14.3 ms to 16 ms) |
| Someone writing | 10 KB | 10,000 | 73.4 ms (72.7 ms to 76.9 ms) | 171 ms (167 ms to 176 ms) | 193 ms (192 ms to 193 ms) | 169 ms (167 ms to 171 ms) |
| Someone writing | 100 KB | 100 | 0.14 ms (0.13 ms to 0.15 ms) | 2.2 ms (2.1 ms to 2.4 ms) | 2.7 ms (2.5 ms to 2.7 ms) | 2.6 ms (2.6 ms to 2.8 ms) |
| Someone writing | 100 KB | 1,000 | 1.3 ms (1.2 ms to 1.3 ms) | 15.3 ms (15.1 ms to 15.7 ms) | 25.7 ms (24.9 ms to 25.9 ms) | 17.3 ms (16.7 ms to 23 ms) |
| Someone writing | 100 KB | 10,000 | 16.8 ms (16.4 ms to 17.3 ms) | 173 ms (171 ms to 174 ms) | 238 ms (238 ms to 239 ms) | 170 ms (166 ms to 174 ms) |
| Someone writing | 1 MB | 100 | 0.13 ms (0.13 ms to 0.15 ms) | 17 ms (16.2 ms to 17.1 ms) | 31.5 ms (30.8 ms to 33.4 ms) | 31.8 ms (30.6 ms to 34.7 ms) |
| Someone writing | 1 MB | 1,000 | 1.4 ms (1.3 ms to 1.5 ms) | 43.2 ms (41.6 ms to 47 ms) | 264 ms (251 ms to 289 ms) | 67.1 ms (63 ms to 72.7 ms) |
| Someone writing | 1 MB | 10,000 | 10.7 ms (10.5 ms to 11.9 ms) | – | 2.3 s (2.2 s to 2.6 s) | 218 ms (214 ms to 227 ms) |
| Small edits all over the text | 10 KB | 100 | 0.27 ms (0.25 ms to 0.33 ms) | 0.46 ms (0.44 ms to 0.55 ms) | 0.59 ms (0.55 ms to 0.59 ms) | 0.55 ms (0.52 ms to 0.63 ms) |
| Small edits all over the text | 10 KB | 1,000 | 6.3 ms (6.2 ms to 7.6 ms) | 7.8 ms (7 ms to 8 ms) | 8.3 ms (8.1 ms to 9 ms) | 7.4 ms (7.1 ms to 7.6 ms) |
| Small edits all over the text | 10 KB | 10,000 | 124 ms (121 ms to 126 ms) | 134 ms (126 ms to 138 ms) | 145 ms (144 ms to 148 ms) | 133 ms (127 ms to 137 ms) |
| Small edits all over the text | 100 KB | 100 | 0.27 ms (0.26 ms to 0.31 ms) | 3 ms (3 ms to 3.5 ms) | 3.9 ms (3.8 ms to 4 ms) | 3.8 ms (3.7 ms to 3.9 ms) |
| Small edits all over the text | 100 KB | 1,000 | 1.8 ms (1.8 ms to 1.9 ms) | 12.4 ms (11.9 ms to 13.6 ms) | 20.8 ms (20.2 ms to 21.2 ms) | 12.6 ms (12.4 ms to 13.2 ms) |
| Small edits all over the text | 100 KB | 10,000 | 31.2 ms (30.2 ms to 35.3 ms) | 163 ms (162 ms to 163 ms) | 213 ms (212 ms to 214 ms) | 157 ms (154 ms to 160 ms) |
| Small edits all over the text | 1 MB | 100 | 0.34 ms (0.33 ms to 0.39 ms) | 29 ms (28.6 ms to 31 ms) | 49 ms (47.7 ms to 50.1 ms) | 50.2 ms (47.9 ms to 53.5 ms) |
| Small edits all over the text | 1 MB | 1,000 | 2.5 ms (2.4 ms to 2.7 ms) | 40.4 ms (40.2 ms to 42.3 ms) | 223 ms (213 ms to 229 ms) | 65.1 ms (59.3 ms to 67.8 ms) |
| Small edits all over the text | 1 MB | 10,000 | 15.9 ms (15.5 ms to 16.5 ms) | – | 1.5 s (1.4 s to 1.6 s) | 242 ms (240 ms to 248 ms) |

#### Time to search every version

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 0.45 ms (0.32 ms to 0.54 ms) | 0.58 ms (0.57 ms to 0.81 ms) | 0.16 ms (0.15 ms to 0.16 ms) | 0.18 ms (0.17 ms to 0.21 ms) |
| Someone writing | 10 KB | 1,000 | 3.2 ms (3 ms to 3.5 ms) | 5.4 ms (5.1 ms to 5.6 ms) | 2.3 ms (2.1 ms to 2.4 ms) | 2 ms (1.8 ms to 2.3 ms) |
| Someone writing | 10 KB | 10,000 | 28.1 ms (26.5 ms to 33.2 ms) | 126 ms (126 ms to 129 ms) | 25.9 ms (25.2 ms to 26.8 ms) | 41 ms (36.2 ms to 50.2 ms) |
| Someone writing | 100 KB | 100 | 0.58 ms (0.56 ms to 0.64 ms) | 7.6 ms (7.5 ms to 7.7 ms) | 1.2 ms (1.1 ms to 1.2 ms) | 1.3 ms (1.2 ms to 3.7 ms) |
| Someone writing | 100 KB | 1,000 | 3.4 ms (3.3 ms to 3.7 ms) | 66.3 ms (65.4 ms to 67.3 ms) | 12.5 ms (12.2 ms to 12.8 ms) | 12.6 ms (12.2 ms to 17.5 ms) |
| Someone writing | 100 KB | 10,000 | 30.3 ms (29.6 ms to 30.6 ms) | 799 ms (789 ms to 809 ms) | 89.2 ms (87 ms to 112 ms) | 94.9 ms (93.9 ms to 97.7 ms) |
| Someone writing | 1 MB | 100 | 2.2 ms (2.2 ms to 2.3 ms) | 89.9 ms (87.6 ms to 91.6 ms) | 23.3 ms (21.2 ms to 27.2 ms) | 24 ms (21.6 ms to 46.9 ms) |
| Someone writing | 1 MB | 1,000 | 5.2 ms (4.9 ms to 5.5 ms) | 853 ms (846 ms to 908 ms) | 228 ms (216 ms to 261 ms) | 232 ms (211 ms to 298 ms) |
| Someone writing | 1 MB | 10,000 | 36.2 ms (35.1 ms to 38.3 ms) | – | 2.9 s (2.8 s to 3.1 s) | 3.2 s (3.1 s to 3.3 s) |
| Small edits all over the text | 10 KB | 100 | 0.46 ms (0.43 ms to 0.93 ms) | 0.61 ms (0.58 ms to 0.66 ms) | 0.18 ms (0.17 ms to 0.25 ms) | 0.18 ms (0.16 ms to 0.21 ms) |
| Small edits all over the text | 10 KB | 1,000 | 5.4 ms (3.4 ms to 6.1 ms) | 5.6 ms (5.5 ms to 6.2 ms) | 2.3 ms (2 ms to 3.8 ms) | 2 ms (1.9 ms to 3.6 ms) |
| Small edits all over the text | 10 KB | 10,000 | 28.6 ms (27.2 ms to 36.5 ms) | 88.3 ms (86.9 ms to 101 ms) | 22 ms (20.3 ms to 32.7 ms) | 39.5 ms (37.4 ms to 41 ms) |
| Small edits all over the text | 100 KB | 100 | 0.54 ms (0.51 ms to 0.85 ms) | 7.5 ms (7.3 ms to 8.3 ms) | 1.2 ms (0.99 ms to 1.3 ms) | 1.4 ms (1.2 ms to 1.4 ms) |
| Small edits all over the text | 100 KB | 1,000 | 4 ms (3.8 ms to 4.1 ms) | 77.8 ms (74.6 ms to 81.9 ms) | 11.2 ms (11.1 ms to 11.6 ms) | 12.7 ms (12.1 ms to 12.9 ms) |
| Small edits all over the text | 100 KB | 10,000 | 35.5 ms (34.9 ms to 43.3 ms) | 848 ms (844 ms to 862 ms) | 86.5 ms (85.2 ms to 88.7 ms) | 87 ms (86 ms to 88.4 ms) |
| Small edits all over the text | 1 MB | 100 | 2.2 ms (2 ms to 2.4 ms) | 91.2 ms (84.3 ms to 94.2 ms) | 20.6 ms (19 ms to 22.2 ms) | 19.9 ms (16.8 ms to 37.8 ms) |
| Small edits all over the text | 1 MB | 1,000 | 6.1 ms (6 ms to 7.5 ms) | 862 ms (856 ms to 866 ms) | 194 ms (174 ms to 219 ms) | 174 ms (160 ms to 244 ms) |
| Small edits all over the text | 1 MB | 10,000 | 54.3 ms (52.8 ms to 55.1 ms) | – | 2.2 s (2.1 s to 2.3 s) | 2.3 s (2.2 s to 2.5 s) |

#### The history as a file

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 99.3 KB | 1 MB | 12.7 KB | 12.7 KB |
| Someone writing | 10 KB | 1,000 | 970 KB | 12.1 MB | 38.4 KB | 148 KB |
| Someone writing | 10 KB | 10,000 | 11.4 MB | 243 MB | 323 KB | 2.8 MB |
| Someone writing | 100 KB | 100 | 269 KB | 10.2 MB | 104 KB | 104 KB |
| Someone writing | 100 KB | 1,000 | 1.3 MB | 104 MB | 132 KB | 1.1 MB |
| Someone writing | 100 KB | 10,000 | 12.9 MB | 1.2 GB | 424 KB | 12.1 MB |
| Someone writing | 1 MB | 100 | 1.7 MB | 102 MB | 1 MB | 1 MB |
| Someone writing | 1 MB | 1,000 | 3 MB | 1 GB | 1 MB | 10.2 MB |
| Someone writing | 1 MB | 10,000 | 16.4 MB | – | 1.4 MB | 105 MB |
| Small edits all over the text | 10 KB | 100 | 116 KB | 1 MB | 12.3 KB | 12.3 KB |
| Small edits all over the text | 10 KB | 1,000 | 1 MB | 11 MB | 32.7 KB | 132 KB |
| Small edits all over the text | 10 KB | 10,000 | 12.4 MB | 161 MB | 252 KB | 1.9 MB |
| Small edits all over the text | 100 KB | 100 | 299 KB | 10.2 MB | 104 KB | 104 KB |
| Small edits all over the text | 100 KB | 1,000 | 1.5 MB | 102 MB | 126 KB | 1 MB |
| Small edits all over the text | 100 KB | 10,000 | 13.3 MB | 1.1 GB | 357 KB | 11.3 MB |
| Small edits all over the text | 1 MB | 100 | 1.7 MB | 102 MB | 1 MB | 1 MB |
| Small edits all over the text | 1 MB | 1,000 | 3.5 MB | 1 GB | 1 MB | 10.2 MB |
| Small edits all over the text | 1 MB | 10,000 | 20.3 MB | – | 1.3 MB | 106 MB |

#### The history as a compressed file

| Writing | Text | Versions | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 22.9 KB | 12.6 KB | 5.5 KB | 5.5 KB |
| Someone writing | 10 KB | 1,000 | 192 KB | 93.9 KB | 14.7 KB | 21.3 KB |
| Someone writing | 10 KB | 10,000 | 2.2 MB | 15.2 MB | 117 KB | 294 KB |
| Someone writing | 100 KB | 100 | 79 KB | 2.8 MB | 38.1 KB | 38.1 KB |
| Someone writing | 100 KB | 1,000 | 304 KB | 26.7 MB | 47 KB | 295 KB |
| Someone writing | 100 KB | 10,000 | 2.7 MB | 258 MB | 151 KB | 2.8 MB |
| Someone writing | 1 MB | 100 | 571 KB | 35.4 MB | 359 KB | 359 KB |
| Someone writing | 1 MB | 1,000 | 837 KB | 353 MB | 368 KB | 3.5 MB |
| Someone writing | 1 MB | 10,000 | 3.7 MB | – | 472 KB | 35.2 MB |
| Small edits all over the text | 10 KB | 100 | 30.1 KB | 12.3 KB | 5.5 KB | 5.5 KB |
| Small edits all over the text | 10 KB | 1,000 | 251 KB | 84.8 KB | 13.7 KB | 22.3 KB |
| Small edits all over the text | 10 KB | 10,000 | 3.5 MB | 1.2 MB | 95.9 KB | 161 KB |
| Small edits all over the text | 100 KB | 100 | 96 KB | 2.8 MB | 38.2 KB | 38.2 KB |
| Small edits all over the text | 100 KB | 1,000 | 452 KB | 29.2 MB | 46.8 KB | 318 KB |
| Small edits all over the text | 100 KB | 10,000 | 3.9 MB | 366 MB | 134 KB | 3.9 MB |
| Small edits all over the text | 1 MB | 100 | 594 KB | 35.4 MB | 359 KB | 359 KB |
| Small edits all over the text | 1 MB | 1,000 | 1.1 MB | 355 MB | 368 KB | 3.6 MB |
| Small edits all over the text | 1 MB | 10,000 | 5.8 MB | – | 459 KB | 37.3 MB |

<!-- end of comparison -->
