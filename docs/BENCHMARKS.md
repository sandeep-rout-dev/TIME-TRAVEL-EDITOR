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

- **Structural sharing carries through to disk.** Our records add up to about 12.6 MB: 1.7 KB per version, against 1 MB per version for full copies. **Chrome needs more to keep them:** 32.0 MB, measured in Phase 6.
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

**How it is measured.** Every measurement runs in a fresh Node process, five times per cell, with the order of the methods shuffled each time. Tables show the median, with the lowest and highest in brackets. A measurement starts only when other programs use less than 20% of the processor and at least 3 GB of memory is free. It is thrown away and repeated if that is no longer true when it ends, or if the processor was more than 35% busy during it. What would need more than 4 GB is calculated and says so.

**The writing.** One trace types sentences from this project's own notes (38 KB, used in turn when a longer text is needed), with typing mistakes, rewrites and branches. The other makes small edits all over the text, the worst case for sharing.

**What was corrected on the way.** Every earlier full run was thrown away, and the claims made from them are withdrawn. An independent review found the comparison unfair to the simpler methods:

- The list of changes built a whole new text at every step. It is now an undo log that edits one text in place, as simple editors do, and starts from the newest version or a stored copy, whichever is nearer. Opening an old version of a long text became hundreds of times faster.
- Rootline was not charged for its own starting text.
- The plain text comparison gave up early and marked far too much as changed.
- Compressed sizes were given with gzip only, which cannot see repeats more than 32 KB apart.

Before that, memory readings were too low because Node freed some of its own code during long builds, and three smaller things favoured Rootline. Each has a test now.

### What it shows

Medians for a 1 MB text with 10,000 versions. The best measured value of each row is bold.

| | Rootline | List of changes | Changes + copy every 100 | Full copies |
|---|---:|---:|---:|---:|
| **Someone writing** | | | | |
| Memory | 27.5 MB | **3.3 MB** | 106 MB | 10 GB (calculated) |
| Open a random version | 0.39 ms | 1.2 ms | **0.33 ms** | – |
| Open the newest version | 0.46 ms | **0.072 ms** | 0.16 ms | – |
| Compare two random versions | **12.1 ms** | 17.4 ms | 14.9 ms | – |
| Search every version | 42.5 ms | **13.1 ms** | 13.4 ms | – |
| History as a file | 16.4 MB | **1.4 MB** | 105 MB | – |
| **Small edits all over the text** | | | | |
| Memory | 30.5 MB | **3.2 MB** | 106 MB | 10 GB (calculated) |
| Open a random version | **0.61 ms** | 9.9 ms | 0.62 ms | – |
| Open the newest version | 0.53 ms | **0.062 ms** | 0.16 ms | – |
| Compare two random versions | **16.5 ms** | 99.8 ms | 78 ms | – |
| Search every version | **55.1 ms** | 93.4 ms | 93.4 ms | – |
| History as a file | 20.3 MB | **1.3 MB** | 106 MB | – |

- **Rootline sits between the simpler methods.** On long texts with many versions it opens any version about as fast as changes with regular copies, with about a quarter of the memory. A list of changes needs about a ninth of Rootline's memory, and is slower to open old versions.
- **Full copies are the only method it beats by a wide margin in space.** At 1 MB and 1,000 versions, both measured, it uses 5.1 MB against 1 GB.
- **It compares long texts well.** At 1 MB it is the fastest in every case, by a little for ordinary writing and by several times for scattered edits. At every length it marks as few letters as changed as the others or fewer, up to 42% fewer.
- **A well-written list of changes is good enough for many editors.** Even its slowest case here, 9.9 ms to open a version, is faster than one frame on a screen.

### When a simpler method is better

- **Whenever space matters most.** A list of changes takes the least memory and makes the smallest file in every case, alone or level with the same list plus copies.
- **Short texts.** At 10 KB and 10,000 versions, changes with a copy every 100 use a sixth of Rootline's memory or less (3.5 MB against 22.2 MB for writing) and open any version in under 0.04 ms. At 100 KB they use about half.
- **Comparing versions of a short text.** At 10 KB and 10,000 versions Rootline needs 75.1 ms for writing and 190 ms for scattered edits. The others need about 22 and 40 ms. At 100 KB and 10,000 versions it is slower too.
- **Searching.** Both lists of changes search faster in nearly every case, 1.6 to 4 times for ordinary writing. Rootline wins only at 1 MB with 1,000 or more scattered edits. Full copies are the slowest to search.
- **Typing.** The lists of changes record an edit faster, except at 1 MB with 10,000 scattered edits, where they are level. Rootline never averaged more than 0.025 ms per edit, so nobody would notice.
- **The newest version.** The simpler methods have its text ready or nearly so. Rootline puts it together, in about half a millisecond at 1 MB.
- **Opening at once.** Full copies open any version in under a microsecond. With few versions of a short text they are the simplest choice: a hundred copies of 10 KB take 1.1 MB.

### Compressed files

Rootline's own download uses gzip, which remembers only the last 32 KB. When a text is longer than that, gzip cannot see that the next copy repeats it, so full copies look enormous: 353 MB for 1,000 versions of 1 MB. Brotli, set to remember 16 MB, stores the same copies in 37.3 KB.

**With brotli, Rootline's file is the largest in every case measured,** at 434 KB in that example. Checksums and the links between nodes hardly compress. So "smaller than compressed full copies" is true only with gzip, and Rootline does not claim it. The long texts here repeat a 38 KB sample, which also helps brotli; real writing would compress less, whatever the method.

### Claims that hold in every run

The least favourable of all runs and both kinds of writing: Rootline's worst run against the other method's best.

| Rootline at 1 MB | Compared with | Versions | At least |
|---|---|---:|---:|
| Less memory | Full copies | 1,000 | 178 times |
| Faster search of every version | Full copies | 1,000 | 95 times |
| Less memory | Changes + copy every 100 | 10,000 | 3.4 times |
| Faster opening of a random version | List of changes | 10,000 | 2.2 times |

### Limits of this comparison

- One laptop, one JavaScript engine, simulated writing.
- The simpler methods are our own versions of them. A product would tune them further, for example by joining neighbouring changes or by keeping recently opened texts.
- A method holds only what it needs for these tasks. Rootline also keeps who wrote each letter and a checksum of every piece, which costs space the others don't spend.

### In Chrome

`cd apps/web && npx playwright test storage --workers=1 --repeat-each=4`, a 1 MB document with 7,600 versions, 4 runs:

| | Result |
|---|---:|
| Space Chrome uses for it | 32.0 MB |
| Full copies of every version (calculated) | 7.6 GB |
| Whole history as a compressed file | 2.8 MB |
| Saving after a typed word, until the storage worker answers (100 saves) | 1.4–1.6 ms |
| Slowest of those saves | 155 ms |
| Loading the page until the text can be read (20 loads) | 2.1–2.3 s |
| Slowest of those loads | 2.9 s |

The ranges are the medians of the 4 runs. The slowest save of each run took 4, 32, 96 and 155 ms. Saving runs in a worker, so a slow one doesn't hold up typing.

### Every result

**To repeat it:** `npm run compare -w @rootline/core`, then `node packages/core/bench/compare/report.ts`.

<!-- comparison: made by bench/compare/report.ts -->

#### Memory for all versions

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 241 KB (241 KB to 244 KB) | 1.1 MB | 71.5 KB | 71.5 KB |
| Someone writing | 10 KB | 1,000 | 2.2 MB | 12 MB | 170 KB | 278 KB |
| Someone writing | 10 KB | 10,000 | 22.2 MB | 242 MB | 1.1 MB | 3.5 MB |
| Someone writing | 100 KB | 100 | 493 KB (493 KB to 497 KB) | 10.1 MB | 257 KB | 257 KB |
| Someone writing | 100 KB | 1,000 | 2.6 MB | 102 MB | 352 KB | 1.3 MB |
| Someone writing | 100 KB | 10,000 | 23.4 MB | 1.1 GB | 1.3 MB | 12.8 MB |
| Someone writing | 1 MB | 100 | 2.8 MB | 100 MB | 2.1 MB | 2.1 MB |
| Someone writing | 1 MB | 1,000 | 5.1 MB | 1 GB | 2.2 MB | 11.2 MB |
| Someone writing | 1 MB | 10,000 | 27.5 MB (27.5 MB to 27.6 MB) | 10 GB (calculated) | 3.3 MB | 106 MB |
| Small edits all over the text | 10 KB | 100 | 268 KB | 1 MB | 67.6 KB | 67.6 KB |
| Small edits all over the text | 10 KB | 1,000 | 2.1 MB | 10.9 MB | 158 KB | 256 KB |
| Small edits all over the text | 10 KB | 10,000 | 26.1 MB (26 MB to 26.1 MB) | 160 MB | 1 MB | 2.7 MB |
| Small edits all over the text | 100 KB | 100 | 547 KB | 10 MB | 253 KB (253 KB to 255 KB) | 253 KB (253 KB to 255 KB) |
| Small edits all over the text | 100 KB | 1,000 | 2.7 MB | 101 MB | 342 KB (342 KB to 343 KB) | 1.2 MB |
| Small edits all over the text | 100 KB | 10,000 | 22.8 MB | 1.1 GB | 1.2 MB | 12 MB |
| Small edits all over the text | 1 MB | 100 | 2.9 MB | 100 MB | 2.1 MB | 2.1 MB |
| Small edits all over the text | 1 MB | 1,000 | 5.6 MB | 1 GB | 2.2 MB | 11.2 MB |
| Small edits all over the text | 1 MB | 10,000 | 30.5 MB | 10 GB (calculated) | 3.2 MB | 106 MB |

#### Time to open a random version

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 3 µs (2.4 µs to 3.7 µs) | 0.2 µs (0.2 µs to 0.3 µs) | 0.023 ms (0.016 ms to 0.026 ms) | 0.018 ms (0.016 ms to 0.027 ms) |
| Someone writing | 10 KB | 1,000 | 5.8 µs (4.5 µs to 0.011 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.074 ms (0.073 ms to 0.078 ms) | 0.051 ms (0.046 ms to 0.054 ms) |
| Someone writing | 10 KB | 10,000 | 0.01 ms (9.9 µs to 0.011 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.26 ms (0.24 ms to 0.26 ms) | 0.028 ms (0.027 ms to 0.039 ms) |
| Someone writing | 100 KB | 100 | 0.029 ms (0.028 ms to 0.04 ms) | 0.2 µs | 0.075 ms (0.069 ms to 0.095 ms) | 0.081 ms (0.064 ms to 0.1 ms) |
| Someone writing | 100 KB | 1,000 | 0.049 ms (0.027 ms to 0.058 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.11 ms (0.1 ms to 0.14 ms) | 0.1 ms (0.092 ms to 0.13 ms) |
| Someone writing | 100 KB | 10,000 | 0.055 ms (0.05 ms to 0.07 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.34 ms (0.32 ms to 0.38 ms) | 0.084 ms (0.082 ms to 0.14 ms) |
| Someone writing | 1 MB | 100 | 0.29 ms (0.27 ms to 0.31 ms) | 0.2 µs | 0.29 ms (0.27 ms to 0.33 ms) | 0.28 ms (0.27 ms to 0.3 ms) |
| Someone writing | 1 MB | 1,000 | 0.3 ms (0.27 ms to 0.35 ms) | 0.2 µs | 0.4 ms (0.39 ms to 0.46 ms) | 0.32 ms (0.31 ms to 0.36 ms) |
| Someone writing | 1 MB | 10,000 | 0.39 ms (0.36 ms to 0.52 ms) | – | 1.2 ms (1.2 ms to 1.3 ms) | 0.33 ms (0.33 ms to 0.35 ms) |
| Small edits all over the text | 10 KB | 100 | 4.2 µs (4.2 µs to 0.011 ms) | 0.3 µs | 0.027 ms (0.027 ms to 0.04 ms) | 0.029 ms (0.026 ms to 0.036 ms) |
| Small edits all over the text | 10 KB | 1,000 | 5.4 µs (5.1 µs to 5.6 µs) | 0.3 µs (0.3 µs to 0.4 µs) | 0.098 ms (0.093 ms to 0.13 ms) | 0.056 ms (0.053 ms to 0.058 ms) |
| Small edits all over the text | 10 KB | 10,000 | 0.013 ms (0.013 ms to 0.014 ms) | 0.4 µs | 0.48 ms (0.47 ms to 0.49 ms) | 0.035 ms (0.033 ms to 0.04 ms) |
| Small edits all over the text | 100 KB | 100 | 0.039 ms (0.036 ms to 0.04 ms) | 0.3 µs (0.3 µs to 0.4 µs) | 0.1 ms (0.1 ms to 0.11 ms) | 0.1 ms (0.097 ms to 0.1 ms) |
| Small edits all over the text | 100 KB | 1,000 | 0.081 ms (0.079 ms to 0.084 ms) | 0.4 µs (0.3 µs to 0.5 µs) | 0.25 ms (0.25 ms to 0.27 ms) | 0.15 ms (0.12 ms to 0.16 ms) |
| Small edits all over the text | 100 KB | 10,000 | 0.087 ms (0.08 ms to 0.12 ms) | 0.2 µs | 1 ms (0.99 ms to 1 ms) | 0.098 ms (0.098 ms to 0.11 ms) |
| Small edits all over the text | 1 MB | 100 | 0.28 ms (0.24 ms to 0.29 ms) | 0.2 µs | 0.38 ms (0.37 ms to 0.41 ms) | 0.39 ms (0.39 ms to 0.41 ms) |
| Small edits all over the text | 1 MB | 1,000 | 0.37 ms (0.35 ms to 0.39 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 1.3 ms (1.3 ms to 1.4 ms) | 0.62 ms (0.59 ms to 0.64 ms) |
| Small edits all over the text | 1 MB | 10,000 | 0.61 ms (0.59 ms to 1 ms) | – | 9.9 ms (9.5 ms to 11.1 ms) | 0.62 ms (0.6 ms to 0.64 ms) |

#### Time to open the newest version

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 3.1 µs (2.6 µs to 4.1 µs) | 0.1 µs (0.1 µs to 0.3 µs) | 1.7 µs (1.5 µs to 3 µs) | 2 µs (1.5 µs to 3.1 µs) |
| Someone writing | 10 KB | 1,000 | 0.011 ms (4.9 µs to 0.015 ms) | 0.1 µs (0.1 µs to 0.3 µs) | 1.6 µs (1.6 µs to 1.8 µs) | 2.5 µs (2 µs to 7.9 µs) |
| Someone writing | 10 KB | 10,000 | 0.01 ms (9.7 µs to 0.011 ms) | 0.2 µs (0.2 µs to 1.5 µs) | 3.7 µs (3.4 µs to 3.8 µs) | 0.018 ms (0.011 ms to 0.021 ms) |
| Someone writing | 100 KB | 100 | 0.027 ms (0.025 ms to 0.031 ms) | 0.1 µs (0.1 µs to 0.4 µs) | 0.01 ms (9.5 µs to 0.015 ms) | 9.3 µs (7.6 µs to 0.018 ms) |
| Someone writing | 100 KB | 1,000 | 0.029 ms (0.025 ms to 0.034 ms) | 0.2 µs (0.1 µs to 0.3 µs) | 0.011 ms (0.01 ms to 0.012 ms) | 0.011 ms (8.8 µs to 0.016 ms) |
| Someone writing | 100 KB | 10,000 | 0.046 ms (0.039 ms to 0.05 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.013 ms (0.012 ms to 0.013 ms) | 0.015 ms (0.013 ms to 0.018 ms) |
| Someone writing | 1 MB | 100 | 0.28 ms (0.25 ms to 0.3 ms) | 0.1 µs | 0.02 ms (0.018 ms to 0.024 ms) | 0.02 ms (0.019 ms to 0.032 ms) |
| Someone writing | 1 MB | 1,000 | 0.33 ms (0.27 ms to 0.36 ms) | 0.1 µs | 0.022 ms (0.02 ms to 0.093 ms) | 0.048 ms (0.047 ms to 0.056 ms) |
| Someone writing | 1 MB | 10,000 | 0.46 ms (0.39 ms to 0.55 ms) | – | 0.072 ms (0.058 ms to 0.11 ms) | 0.16 ms (0.15 ms to 0.17 ms) |
| Small edits all over the text | 10 KB | 100 | 4.2 µs (4.1 µs to 5.9 µs) | 0.2 µs (0.1 µs to 0.2 µs) | 1.7 µs (1.7 µs to 2.8 µs) | 1.7 µs (1.5 µs to 1.8 µs) |
| Small edits all over the text | 10 KB | 1,000 | 5.2 µs (4.9 µs to 5.2 µs) | 0.2 µs (0.1 µs to 0.2 µs) | 5.3 µs (5.2 µs to 6.3 µs) | 5.2 µs (5.1 µs to 5.2 µs) |
| Small edits all over the text | 10 KB | 10,000 | 0.013 ms (0.012 ms to 0.013 ms) | 0.2 µs (0.1 µs to 0.2 µs) | 2.3 µs (2.3 µs to 2.4 µs) | 2.5 µs (2.3 µs to 9.3 µs) |
| Small edits all over the text | 100 KB | 100 | 0.035 ms (0.034 ms to 0.036 ms) | 0.2 µs (0.2 µs to 0.3 µs) | 0.011 ms (0.01 ms to 0.011 ms) | 0.011 ms (0.01 ms to 0.011 ms) |
| Small edits all over the text | 100 KB | 1,000 | 0.044 ms (0.043 ms to 0.044 ms) | 0.2 µs (0.1 µs to 0.4 µs) | 0.01 ms (9.9 µs to 0.011 ms) | 0.01 ms (9.5 µs to 0.011 ms) |
| Small edits all over the text | 100 KB | 10,000 | 0.037 ms (0.035 ms to 0.041 ms) | 0.2 µs | 0.011 ms (9.6 µs to 0.011 ms) | 0.031 ms (0.024 ms to 0.038 ms) |
| Small edits all over the text | 1 MB | 100 | 0.24 ms (0.23 ms to 0.28 ms) | 0.1 µs | 0.018 ms (0.018 ms to 0.029 ms) | 0.019 ms (0.017 ms to 0.032 ms) |
| Small edits all over the text | 1 MB | 1,000 | 0.36 ms (0.35 ms to 0.38 ms) | 0.2 µs | 0.019 ms (0.019 ms to 0.024 ms) | 0.055 ms (0.053 ms to 0.091 ms) |
| Small edits all over the text | 1 MB | 10,000 | 0.53 ms (0.53 ms to 1.3 ms) | – | 0.062 ms (0.058 ms to 0.084 ms) | 0.16 ms (0.14 ms to 0.19 ms) |

#### Time per edit

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 0.011 ms (7.8 µs to 0.013 ms) | 1.6 µs (1.4 µs to 2.7 µs) | 2.2 µs (1.7 µs to 3 µs) | 1.6 µs (1.3 µs to 2 µs) |
| Someone writing | 10 KB | 1,000 | 6 µs (5.4 µs to 7.2 µs) | 3.1 µs (3 µs to 3.9 µs) | 1.2 µs (0.8 µs to 1.6 µs) | 0.87 µs (0.79 µs to 2.1 µs) |
| Someone writing | 10 KB | 10,000 | 7.1 µs (6.5 µs to 8.7 µs) | 0.013 ms | 0.95 µs (0.91 µs to 1.2 µs) | 1.2 µs (1.2 µs to 1.5 µs) |
| Someone writing | 100 KB | 100 | 0.012 ms (8.6 µs to 0.015 ms) | 0.023 ms (0.02 ms to 0.028 ms) | 1.5 µs (1.3 µs to 2 µs) | 1.5 µs (1.3 µs to 1.8 µs) |
| Someone writing | 100 KB | 1,000 | 6.2 µs (5.1 µs to 8.3 µs) | 0.06 ms (0.055 ms to 0.073 ms) | 0.82 µs (0.8 µs to 1.5 µs) | 1.2 µs (0.88 µs to 2.4 µs) |
| Someone writing | 100 KB | 10,000 | 7 µs (6.7 µs to 7.3 µs) | 0.054 ms (0.053 ms to 0.055 ms) | 0.99 µs (0.96 µs to 1.1 µs) | 1.6 µs (1.5 µs to 2.4 µs) |
| Someone writing | 1 MB | 100 | 0.017 ms (0.016 ms to 0.02 ms) | 0.29 ms (0.28 ms to 0.3 ms) | 4.2 µs (3.8 µs to 4.4 µs) | 4.1 µs (3.8 µs to 4.4 µs) |
| Someone writing | 1 MB | 1,000 | 8.9 µs (8 µs to 0.015 ms) | 0.31 ms (0.3 ms to 0.33 ms) | 1.5 µs (1.4 µs to 2 µs) | 3.2 µs (3.1 µs to 3.8 µs) |
| Someone writing | 1 MB | 10,000 | 9.5 µs (8.7 µs to 0.01 ms) | – | 1.5 µs (1.5 µs to 1.6 µs) | 3.9 µs (3.5 µs to 4.2 µs) |
| Small edits all over the text | 10 KB | 100 | 0.013 ms (0.012 ms to 0.013 ms) | 2.6 µs (2.5 µs to 2.8 µs) | 1.8 µs (1.8 µs to 3.1 µs) | 1.8 µs (1.8 µs to 2.7 µs) |
| Small edits all over the text | 10 KB | 1,000 | 8.4 µs (7.8 µs to 9.4 µs) | 3.6 µs (3.4 µs to 4 µs) | 1.6 µs (1.6 µs to 2.9 µs) | 1.7 µs (1.5 µs to 1.9 µs) |
| Small edits all over the text | 10 KB | 10,000 | 9.9 µs (9.8 µs to 0.011 ms) | 0.011 ms | 2.2 µs (2.1 µs to 2.5 µs) | 2.6 µs (2.4 µs to 2.7 µs) |
| Small edits all over the text | 100 KB | 100 | 0.019 ms (0.018 ms to 0.02 ms) | 0.027 ms (0.026 ms to 0.03 ms) | 2.4 µs (2.3 µs to 2.5 µs) | 2.3 µs (1.5 µs to 2.4 µs) |
| Small edits all over the text | 100 KB | 1,000 | 0.012 ms (0.011 ms to 0.014 ms) | 0.066 ms (0.063 ms to 0.071 ms) | 2.3 µs (2.1 µs to 2.4 µs) | 2.4 µs (2.3 µs to 2.7 µs) |
| Small edits all over the text | 100 KB | 10,000 | 6.5 µs (6.1 µs to 8.5 µs) | 0.052 ms (0.05 ms to 0.052 ms) | 1.7 µs (1.6 µs to 1.8 µs) | 2.7 µs (2.5 µs to 3.4 µs) |
| Small edits all over the text | 1 MB | 100 | 0.018 ms (0.017 ms to 0.025 ms) | 0.26 ms (0.25 ms to 0.26 ms) | 9.4 µs (9.2 µs to 9.6 µs) | 9.4 µs (9.3 µs to 0.011 ms) |
| Small edits all over the text | 1 MB | 1,000 | 0.013 ms (0.012 ms to 0.016 ms) | 0.27 ms (0.26 ms to 0.3 ms) | 8.4 µs (8 µs to 9.5 µs) | 9.8 µs (9.5 µs to 0.013 ms) |
| Small edits all over the text | 1 MB | 10,000 | 0.01 ms (9.4 µs to 0.012 ms) | – | 0.01 ms (9.9 µs to 0.011 ms) | 0.012 ms |

#### Time to compare two random versions

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 0.17 ms (0.15 ms to 0.19 ms) | 0.12 ms (0.11 ms to 0.18 ms) | 0.17 ms (0.15 ms to 0.19 ms) | 0.17 ms (0.14 ms to 0.19 ms) |
| Someone writing | 10 KB | 1,000 | 2.8 ms (2.7 ms to 2.9 ms) | 1.5 ms (1.4 ms to 1.8 ms) | 1.5 ms (1.5 ms to 1.8 ms) | 1.5 ms (1.3 ms to 1.6 ms) |
| Someone writing | 10 KB | 10,000 | 75.1 ms (72 ms to 79.2 ms) | 21.6 ms (21.2 ms to 23.4 ms) | 21.4 ms (21.1 ms to 25.6 ms) | 22.6 ms (22.1 ms to 23.4 ms) |
| Someone writing | 100 KB | 100 | 0.2 ms (0.17 ms to 0.2 ms) | 0.34 ms (0.31 ms to 0.42 ms) | 0.42 ms (0.34 ms to 0.44 ms) | 0.39 ms (0.37 ms to 0.47 ms) |
| Someone writing | 100 KB | 1,000 | 1.3 ms (1.2 ms to 1.5 ms) | 1.5 ms (1.4 ms to 2 ms) | 1.6 ms (1.5 ms to 1.7 ms) | 2.1 ms (1.8 ms to 2.6 ms) |
| Someone writing | 100 KB | 10,000 | 17 ms (16.3 ms to 18.1 ms) | 14.5 ms (13.3 ms to 15 ms) | 15.9 ms (14.4 ms to 16.3 ms) | 15 ms (14.6 ms to 19.1 ms) |
| Someone writing | 1 MB | 100 | 0.16 ms (0.14 ms to 0.17 ms) | 1.6 ms (1.5 ms to 1.7 ms) | 2 ms (1.8 ms to 2.2 ms) | 2 ms (1.9 ms to 2.2 ms) |
| Someone writing | 1 MB | 1,000 | 1.4 ms (1.3 ms to 1.9 ms) | 3.3 ms (3.2 ms to 3.5 ms) | 4.4 ms (4.1 ms to 4.7 ms) | 4 ms (3.9 ms to 4.3 ms) |
| Someone writing | 1 MB | 10,000 | 12.1 ms (11 ms to 14.3 ms) | – | 17.4 ms (16.2 ms to 19.4 ms) | 14.9 ms (14.4 ms to 17.7 ms) |
| Small edits all over the text | 10 KB | 100 | 0.42 ms (0.4 ms to 0.47 ms) | 0.44 ms (0.4 ms to 0.49 ms) | 0.54 ms (0.51 ms to 0.61 ms) | 0.53 ms (0.48 ms to 0.63 ms) |
| Small edits all over the text | 10 KB | 1,000 | 8.9 ms (8.9 ms to 9.5 ms) | 2.2 ms (2.1 ms to 2.3 ms) | 2.6 ms (2.6 ms to 3.5 ms) | 1.9 ms (1.7 ms to 1.9 ms) |
| Small edits all over the text | 10 KB | 10,000 | 190 ms (182 ms to 194 ms) | 40.3 ms (39.3 ms to 41.4 ms) | 41.1 ms (40.1 ms to 41.6 ms) | 38.3 ms (38.1 ms to 40.5 ms) |
| Small edits all over the text | 100 KB | 100 | 0.49 ms (0.46 ms to 0.58 ms) | 0.82 ms (0.78 ms to 0.89 ms) | 1 ms (0.94 ms to 1 ms) | 1 ms (0.98 ms to 1.2 ms) |
| Small edits all over the text | 100 KB | 1,000 | 2.9 ms (2.7 ms to 3 ms) | 3.8 ms (3.5 ms to 4.4 ms) | 4.1 ms (3.9 ms to 4.2 ms) | 4.1 ms (3 ms to 4.5 ms) |
| Small edits all over the text | 100 KB | 10,000 | 32.4 ms (30.7 ms to 37.6 ms) | 19.4 ms (18.2 ms to 19.7 ms) | 19.6 ms (18.3 ms to 20 ms) | 18.9 ms (17.9 ms to 20.3 ms) |
| Small edits all over the text | 1 MB | 100 | 0.34 ms (0.34 ms to 0.35 ms) | 2.4 ms (2.4 ms to 2.5 ms) | 3.4 ms (3.3 ms to 3.5 ms) | 3.5 ms (3.4 ms to 3.6 ms) |
| Small edits all over the text | 1 MB | 1,000 | 2.8 ms (2.5 ms to 2.8 ms) | 5.8 ms (5.1 ms to 6.4 ms) | 9.8 ms (8.8 ms to 10.1 ms) | 6.8 ms (6.6 ms to 7.8 ms) |
| Small edits all over the text | 1 MB | 10,000 | 16.5 ms (16 ms to 17.6 ms) | – | 99.8 ms (89.2 ms to 103 ms) | 78 ms (75.7 ms to 85.7 ms) |

#### Time to search every version

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 0.64 ms (0.51 ms to 0.96 ms) | 0.87 ms (0.6 ms to 1 ms) | 0.24 ms (0.2 ms to 0.41 ms) | 0.27 ms (0.24 ms to 0.41 ms) |
| Someone writing | 10 KB | 1,000 | 3.5 ms (3.3 ms to 4.9 ms) | 6.8 ms (6.6 ms to 8 ms) | 1.3 ms (1.2 ms to 1.8 ms) | 1.4 ms (1.3 ms to 1.5 ms) |
| Someone writing | 10 KB | 10,000 | 29.7 ms (27.4 ms to 37.5 ms) | 133 ms (128 ms to 134 ms) | 7.3 ms (6.8 ms to 17.9 ms) | 8.8 ms (8.4 ms to 10.2 ms) |
| Someone writing | 100 KB | 100 | 0.84 ms (0.77 ms to 1.2 ms) | 9.2 ms (8.4 ms to 10.2 ms) | 0.52 ms (0.32 ms to 0.83 ms) | 0.43 ms (0.34 ms to 0.67 ms) |
| Someone writing | 100 KB | 1,000 | 3.9 ms (3.7 ms to 6.7 ms) | 72 ms (70.5 ms to 93.3 ms) | 1.5 ms (1.2 ms to 2.2 ms) | 2.1 ms (1.6 ms to 2.7 ms) |
| Someone writing | 100 KB | 10,000 | 29.3 ms (28.8 ms to 31.2 ms) | 805 ms (802 ms to 828 ms) | 8.2 ms (7.1 ms to 8.6 ms) | 9.5 ms (8.1 ms to 11.7 ms) |
| Someone writing | 1 MB | 100 | 2.5 ms (2.3 ms to 3.2 ms) | 90.8 ms (89.6 ms to 98.1 ms) | 1.4 ms (1.3 ms to 1.7 ms) | 1.5 ms (1.3 ms to 1.8 ms) |
| Someone writing | 1 MB | 1,000 | 5.5 ms (5.1 ms to 6.9 ms) | 865 ms (852 ms to 975 ms) | 2.7 ms (2.5 ms to 2.9 ms) | 2.8 ms (2.7 ms to 3.1 ms) |
| Someone writing | 1 MB | 10,000 | 42.5 ms (36.3 ms to 46.6 ms) | – | 13.1 ms (12.9 ms to 19 ms) | 13.4 ms (13.3 ms to 14.8 ms) |
| Small edits all over the text | 10 KB | 100 | 0.74 ms (0.74 ms to 0.75 ms) | 0.83 ms (0.82 ms to 0.99 ms) | 0.19 ms (0.18 ms to 0.2 ms) | 0.29 ms (0.23 ms to 0.44 ms) |
| Small edits all over the text | 10 KB | 1,000 | 5.7 ms (5.3 ms to 9.5 ms) | 9.9 ms (9.8 ms to 11.2 ms) | 2.3 ms (1.6 ms to 3.5 ms) | 2.4 ms (2.4 ms to 2.6 ms) |
| Small edits all over the text | 10 KB | 10,000 | 50.3 ms (49.7 ms to 55 ms) | 134 ms (133 ms to 148 ms) | 16.1 ms (13.5 ms to 16.7 ms) | 16.9 ms (16.7 ms to 17.1 ms) |
| Small edits all over the text | 100 KB | 100 | 0.77 ms (0.75 ms to 1.2 ms) | 11.5 ms (11.3 ms to 11.8 ms) | 0.4 ms (0.4 ms to 0.44 ms) | 0.45 ms (0.42 ms to 0.51 ms) |
| Small edits all over the text | 100 KB | 1,000 | 6.2 ms (6.2 ms to 6.5 ms) | 118 ms (117 ms to 119 ms) | 3.5 ms (3.3 ms to 3.7 ms) | 3.4 ms (1.9 ms to 3.8 ms) |
| Small edits all over the text | 100 KB | 10,000 | 38.2 ms (37.1 ms to 50.2 ms) | 861 ms (857 ms to 899 ms) | 12.9 ms (12.5 ms to 12.9 ms) | 14.1 ms (13.7 ms to 15.6 ms) |
| Small edits all over the text | 1 MB | 100 | 1.9 ms (1.9 ms to 2 ms) | 86.5 ms (85.6 ms to 86.7 ms) | 1.8 ms (1.8 ms to 1.9 ms) | 1.8 ms (1.8 ms to 2.4 ms) |
| Small edits all over the text | 1 MB | 1,000 | 6.4 ms (6.2 ms to 9 ms) | 882 ms (864 ms to 1.2 s) | 10.5 ms (8.6 ms to 13.7 ms) | 10.8 ms (10.5 ms to 11.1 ms) |
| Small edits all over the text | 1 MB | 10,000 | 55.1 ms (54.4 ms to 58.3 ms) | – | 93.4 ms (91.2 ms to 96 ms) | 93.4 ms (92.1 ms to 132 ms) |

#### The history as a file

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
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

#### Letters a comparison marks as changed

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 278 | 278 | 278 | 278 |
| Someone writing | 10 KB | 1,000 | 3,728 | 5,150 | 5,150 | 5,150 |
| Someone writing | 10 KB | 10,000 | 21,350 | 26,840 | 26,840 | 26,840 |
| Someone writing | 100 KB | 100 | 282 | 282 | 282 | 282 |
| Someone writing | 100 KB | 1,000 | 3,814 | 4,990 | 4,990 | 4,990 |
| Someone writing | 100 KB | 10,000 | 25,670 | 39,180 | 39,180 | 39,180 |
| Someone writing | 1 MB | 100 | 274 | 274 | 274 | 274 |
| Someone writing | 1 MB | 1,000 | 3,898 | 5,078 | 5,078 | 5,078 |
| Someone writing | 1 MB | 10,000 | 27,320 | – | 38,040 | 38,040 |
| Small edits all over the text | 10 KB | 100 | 346 | 526 | 526 | 526 |
| Small edits all over the text | 10 KB | 1,000 | 3,044 | 4,080 | 4,080 | 4,080 |
| Small edits all over the text | 10 KB | 10,000 | 17,010 | 27,860 | 27,860 | 27,860 |
| Small edits all over the text | 100 KB | 100 | 334 | 342 | 342 | 342 |
| Small edits all over the text | 100 KB | 1,000 | 3,248 | 3,815 | 3,815 | 3,815 |
| Small edits all over the text | 100 KB | 10,000 | 22,660 | 34,340 | 34,340 | 34,340 |
| Small edits all over the text | 1 MB | 100 | 366 | 636 | 636 | 636 |
| Small edits all over the text | 1 MB | 1,000 | 3,347 | 4,970 | 4,970 | 4,970 |
| Small edits all over the text | 1 MB | 10,000 | 22,950 | – | 29,710 | 29,710 |

#### The history compressed with gzip, which remembers 32 KB

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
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

#### The history compressed with brotli, which remembers 16 MB here

| Writing | Text | Versions | TTE | Full copies | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|---:|---:|---:|
| Someone writing | 10 KB | 100 | 19.9 KB | 5.1 KB | 5.2 KB | 5.2 KB |
| Someone writing | 10 KB | 1,000 | 168 KB | 12.4 KB | 13.7 KB | 14.6 KB |
| Someone writing | 10 KB | 10,000 | 1.9 MB | 93.2 KB | 101 KB | 118 KB |
| Someone writing | 100 KB | 100 | 51.2 KB | 15.8 KB | 15.6 KB | 15.6 KB |
| Someone writing | 100 KB | 1,000 | 242 KB | 23.8 KB | 23.2 KB | 24.3 KB |
| Someone writing | 100 KB | 10,000 | 2.4 MB | 121 KB | 105 KB | 119 KB |
| Someone writing | 1 MB | 100 | 193 KB | 16.7 KB | 15.7 KB | 15.7 KB |
| Someone writing | 1 MB | 1,000 | 434 KB | 37.3 KB | 23.3 KB | 25.7 KB |
| Someone writing | 1 MB | 10,000 | 3.1 MB | – | 106 KB | 157 KB |
| Small edits all over the text | 10 KB | 100 | 24.6 KB | 5 KB | 5.1 KB | 5.1 KB |
| Small edits all over the text | 10 KB | 1,000 | 186 KB | 11.8 KB | 12.9 KB | 17 KB |
| Small edits all over the text | 10 KB | 10,000 | 2 MB | 89 KB | 91.4 KB | 134 KB |
| Small edits all over the text | 100 KB | 100 | 60.7 KB | 16.2 KB | 15.7 KB | 15.7 KB |
| Small edits all over the text | 100 KB | 1,000 | 315 KB | 32.3 KB | 24 KB | 31.4 KB |
| Small edits all over the text | 100 KB | 10,000 | 2.7 MB | 207 KB | 107 KB | 184 KB |
| Small edits all over the text | 1 MB | 100 | 206 KB | 20.7 KB | 15.8 KB | 15.8 KB |
| Small edits all over the text | 1 MB | 1,000 | 601 KB | 147 KB | 24.6 KB | 49.4 KB |
| Small edits all over the text | 1 MB | 10,000 | 4.4 MB | – | 113 KB | 536 KB |

<!-- end of comparison -->

## Phase 7: the live site

[time-travel-editor.vercel.app](https://time-travel-editor.vercel.app), measured on 23 December 2026 from the same laptop in India: `node build/lighthouse.ts 5 https://time-travel-editor.vercel.app/` in `apps/web`. Median of 5 runs. Lighthouse simulates a slow phone and a fast computer.

| | Phone | Computer |
|---|---:|---:|
| Performance | 100 | 100 |
| Accessibility | 100 | 100 |
| Best practices | 100 | 100 |
| SEO | 100 | 100 |
| First text visible | 0.94 s | 0.28 s |
| Largest element visible | 0.94 s | 0.53 s |
| Layout shift | 0 | 0 |

An earlier set of 5 runs on the same day gave 1.05 s for the phone's first text. In that set, two of the phone's SEO scores were 92, because the site had no `robots.txt`.

## TTE stage 2: a project of many files

**Setup:** same machine, Node 26. `node --expose-gc packages/core/bench/project.ts 100 60000`: 100 files of about 9 KB each, 60,000 simulated keystrokes across them, with pauses, renames and jumps back that start branches. That gives 19,766 entries. Engine and codec only: **no screen and no IndexedDB**, so these are not browser numbers. Ranges are from 3 runs; the last column is one run.

| | 100 files | 1,000 files |
|---|---:|---:|
| One key, median | 0.002 to 0.006 ms | 0.003 ms |
| One step of a drag: file list, what differs from now, text of the open file. Median | 0.03 to 0.07 ms | 0.5 ms |
| The same, slowest of 4,000 steps | 2.1 to 7.8 ms | 11.8 ms |
| Jump to a random entry, median | 0.04 to 0.07 ms | 0.6 ms |
| Text of every file at an entry, median | 0.7 to 1.1 ms | 10 ms |
| Autosave after 5 keys, median (slowest) | 0.2 to 0.3 ms (1.5 to 51.5 ms) | 0.3 ms (4.2 ms) |
| Collecting everything for a first save | 148 to 240 ms | 230 ms |
| Loading with every check | 362 to 623 ms | 433 ms |
| Memory per entry, text and state of all files | 2.9 KB | 3.0 KB |
| Stored, as JSON | 21.7 MB | 32.6 MB |

The limit is 16 ms for a step of a drag with 100 files. The engine leaves at least half of it for the screen, which is measured in stage 4. The slowest steps are single ones, probably pauses for garbage collection; that was not checked.

## TTE stage 5: on screen

**Setup:** same laptop, Chrome, headless, 1440 by 900. A simulated project of 100 files with 15,317 steps on 9 lines, imported and opened from the browser's storage. The timeline is dragged past 239 moments, and 160 keys are typed with the timeline and the history panel open. Ranges are from 2 runs.

| | Before packs (stage 4) | Now |
|---|---:|---:|
| Opening the project | 5.7 to 5.9 s | 1.4 to 1.5 s |
| One moment of a drag, from frame to frame, median | 17.3 to 21.2 ms | 16.7 ms |
| The slowest 5% of them | 28 to 48 ms | 25.1 to 25.4 ms |
| Script and layout for one moment | 16.8 to 23.8 ms | 12.9 to 13.6 ms |
| Key to the next frame, median | 18.9 to 22.6 ms | 18.6 to 22.9 ms |

"Before" is 3 runs for the drag and the keys. 16.7 ms is one frame of the screen, so the median cannot get lower. A slow key now and then remains: the slowest one took 167.6 ms.

## TTE stage 6: the Studio

**Setup:** as in stage 5, the same project of 100 files with 15,317 steps, in Chrome. The timeline is dragged past 152 moments. One run for each row; rows with a range have two.

| | One moment, median | Slowest 5% |
|---|---:|---:|
| Editor without a layer | 16.6 to 16.8 ms | 21.4 to 23.8 ms |
| Word ages | 16.9 to 17.0 ms | 23.6 to 26.0 ms |
| Heatmap | 16.7 to 16.9 ms | 22.9 to 26.6 ms |
| Deleted lines | 17.1 ms | 28.2 ms |
| Replay | 16.6 ms | 17.6 ms |
| Branches | 16.4 ms | 16.7 ms |
| Code DNA | 16.4 ms | 16.8 ms |
| Versions | 16.5 ms | 25.1 ms |
| Statistics | 16.4 ms | 16.7 ms |

16.7 ms is one frame of the screen. Opening the project took as long as in the version before, compared in turns. Runs while the laptop was busy were left out: they were slower for both versions.

Following the lines of one file, in Node, one run each:

| File | Time | Slowest slice |
|---|---:|---:|
| 300 lines, 1,000 points | 71 ms | 6.2 ms |
| 2,000 lines, 2,000 points | 366 ms | 7.3 ms |
| 20,000 lines, 1,000 points | 1.6 s | 10.4 ms |

One more version after that takes 0.3 to 2.7 ms, because the story goes on from where it was.

On screen, one file of 20,000 lines with 1,500 points, one run. "Before" was measured by the review with a file of the same size:

| | Before | Now |
|---|---:|---:|
| The heatmap appears | 11.2 s | 2.5 s |
| It is up to date after a key | 11.4 s | 0.6 s |
| Branches, to the first moment: longest time without an answer | 6.4 s | 0.1 s |
