# Learn

## Phase 1: the persistent rope

### The idea in simple words

A normal string is one long block. To keep every old version you would copy the whole block each time.

A **rope** cuts the text into small pieces (leaves) and hangs them on a binary tree. Each branch remembers how many characters are below it, so to find character 700 you ask at each step: "is it in the left part or the right part?"

**Persistent** means an edit never modifies a node. It makes new copies of just the nodes from the edited leaf up to the root. This is **path copying**.

### Example

Version 1 is `Hello big world`. We change `big ` to `bigger `:

```mermaid
graph TD
  R1["root v1"] --> A["A"]
  R1 --> B["B"]
  A --> L1["'Hell'"]
  A --> L2["'o '"]
  B --> L3["'big '"]
  B --> L4["'world'"]
  R2["root v2 (new)"] --> A
  R2 --> B2["B' (new)"]
  B2 --> L3b["'bigger ' (new)"]
  B2 --> L4
```

Seven nodes exist in v1. The edit made **three** new ones. `A` and everything under it, plus `'world'`, are shared. To open v1, use root v1. Nothing is undone or replayed. (Leaves here are tiny for the picture; real ones hold up to 256 characters.)

### How the code works

Everything is in `packages/core/src/rope.ts`.

1. **`join(l, r)`** glues two balanced trees. If one is taller, walk down its near edge until the heights match, attach there, and rotate on the way up. Cost: the difference in heights.
2. **`split(at)`** walks down to the position, cuts that leaf, and joins the leftover pieces on each side.
3. **`insert` (general)** = split, then join left + new text + right.
4. **`delete` (general)** = split twice, drop the middle, join.
5. **Fast path:** if the edit fits inside one leaf, as normal typing does, skip all that and just path-copy.

**Why AVL rotations?** Without them, always inserting at the front makes a tall, thin tree, and O(log n) becomes O(n).

**Birth stamps and origin runs.** Each node records which version made it. Each leaf records who wrote its characters, such as `[v1 × 4, v7 × 2]`. Phase 3 uses these for diff and blame.

### Complexity

n = characters, M = leaf maximum (256), k = characters inserted or read. The tree has O(n / M) leaves.

| Operation | Time | New memory | Why |
|---|---|---|---|
| `insert` | O(log n + M + k) | O(log n + M + k) | One root-to-leaf path, one or two leaves rewritten, plus the new text |
| `delete` | O(log n + M) | O(log n + M) | Same; deleted subtrees are dropped whole, never visited |
| `split`, `concat` | O(log n + M) | O(log n + M) | `join` costs add up like h₁−h₂, then h₂−h₃ and so on, which totals O(log n), not O(log² n) |
| `charAt` | O(log n) | O(1) | Walk down |
| `originAt` | O(log n + M) | O(1) | Walk down, then scan the leaf's runs |
| `positionAt`, `offsetAt` | O(log n + M) | O(1)* | Branches also store newline counts; scan one leaf. *Small temporary slice |
| `slice` | O(log n + M + k) | O(k) | Skips subtrees outside the range |
| `toString` | O(n) | O(n) | Visits every leaf |
| `length`, `lineCount` | O(1) | O(1) | Stored at the root |
| Open an old version | O(1) | O(1) | It is just another root |

Since M is a constant, people usually say "O(log n)".

### 5 interview questions

**1. Why not just store a string for every version?**
1 MB × 10,000 versions is about 10 GB. Path copying stores only what changed: I measured about 2.2 KB per word-level version on a 1 MB document.

**2. Why not store only the changes, like an undo log?**
A log uses *less* memory than mine. But opening version 5,000 means replaying edits from the nearest snapshot. With mine, every version is a root pointer. I trade some memory for instant access to any version.

**3. How do you know old versions are safe?**
By construction: fields are `readonly` and no function writes to an existing node. By testing: fast-check generates random edit sequences, and after all edits and an extra branch, every earlier version must still equal its saved string.

**4. Why this leaf size?**
Every edit rewrites a whole leaf, so big leaves waste memory per version. Small leaves mean more nodes, a taller tree and slower full reads. I measured 64 to 2048 and chose 256.

**5. How do you know your tests are any good?**
I planted bugs on purpose (mutation testing). At first three survived. One reason was that `fc.double` was generating positions almost always at 0, so I fixed the generator. The last survivor exposed code that could never matter, so I deleted it.

### Trade-offs we rejected

- **Treap, red-black, B-tree:** see DECISIONS.md, number 2.
- **Gap buffer** (one array with a hole at the cursor): excellent for typing, but mutable, so each version needs a full copy.
- **Piece table** (VS Code's approach): very memory-efficient, and can be made persistent with a tree. A rope has text directly in its nodes, which makes the diff and the visualiser simpler.
- **Leaving out origin data:** would save a lot of memory, but it is what makes time blame possible.

## Phase 2: the version graph

### The idea in simple words

Phase 1 gave us a rope where every edit returns a new root. Phase 2 decides **which roots to keep and how they relate**.

Each **version** is a small record: id, rope root, parent, times, an optional label, and a summary of what changed. Versions form a **tree**. Editing an old version adds a second child, which is a new **branch**, and nothing is deleted.

```mermaid
graph TD
  v0["v0 ''"] --> v1["v1 'one '"]
  v1 --> v2["v2 'one two'"]
  v1 --> v3["v3 'one three'  (edited after going back to v1)"]
```

### Coalescing: why not one version per keystroke?

Keystroke versions doubled memory in Phase 1, and a tree of single letters is unreadable. So the newest version stays **open** while you keep typing in one place. It is **sealed** when any of these happen:

| Trigger | Example |
|---|---|
| Pause over 1 second | You stop to think |
| A word starts after a space | `hi ` and `there` become two versions |
| The caret jumps | You click elsewhere |
| Typing ↔ deleting | You type `abcd`, then backspace twice |
| A paste | Several characters arrive at once |
| Navigation or a bookmark | Undo, checkout |
| 100 keystrokes | A very long burst |

Once sealed, a version never changes. Every rule is configurable.

### Binary lifting

Diff and merge (Phase 3) need the **lowest common ancestor** (LCA): the newest version two versions both come from. Walking parent pointers costs O(depth), and depth reaches thousands.

Binary lifting stores, for each version, its ancestor 1, 2, 4, 8 and so on levels up:

```
jumps[v][0] = parent
jumps[v][k] = jumps[ jumps[v][k-1] ][k-1]     the 2^k ancestor is the 2^(k-1) ancestor, twice
```

**Going up d levels** means writing d in binary and jumping for each 1 bit. 13 = 8 + 4 + 1 is three jumps instead of 13 steps.

**Finding the LCA:**

1. Lift the deeper version until both are at the same depth.
2. If they are now equal, that is the answer.
3. Otherwise, for k from large to small, jump both by 2^k if that keeps them *different*.
4. They end just below the answer, so return the parent.

New versions only need their ancestors' tables, so the table grows as you write.

### Complexity

V = number of versions, d = depth of a version.

| Operation | Time | Memory | Why |
|---|---|---|---|
| Keystroke (`insert`, `delete`) | O(log n + M), as in Phase 1 | O(log n + M) if joining the open version; plus O(log d) for a new version | Join: replace the open version's root. New version: add one record and its jump table |
| `checkout(id)`, `version(id)` | O(1) | O(1) | Array index |
| `undo`, `redo` | O(1) | O(1) | Parent pointer; a stored preferred child |
| `ancestorAt`, `lca`, `isAncestor` | O(log d) | O(1) | Binary lifting |
| `path(id)` | O(d) | O(d) | Lists every version on the way |
| `tips`, `bookmarks` | O(V) | O(result) | Scan; fine for an occasional panel refresh |
| Jump table per version | – | O(log d) | One entry per power of two up to the depth |

### 5 interview questions

**1. How does branching work, and why is nothing lost?**
Each version stores a rope root and its parent. Editing a version that already has children makes another child, which is a new branch. Nothing is removed, and sealed versions are frozen, so every version stays reachable by its id. A property test checks that sealed versions never change during random editing and navigation.

**2. How do you group keystrokes into versions?**
The newest version stays open while typing continues in the same place. A pause, a word boundary, a caret jump, a paste or a change between typing and deleting seals it. In simulated writing that gave about 4 keystrokes per version.

**3. What is binary lifting, and why use it here?**
For each version, store its ancestors at distances 1, 2, 4, 8 and so on. Climbing d levels takes one jump per 1 bit of d. LCA is: equalise depths, then jump both by decreasing powers of two while they stay different. It is O(log d) per query with O(log d) memory per version. At depth 3,224 it was about 20× faster than walking parents.

**4. Why not an Euler tour with a sparse table for O(1) LCA?**
That needs the whole tree in advance and must be rebuilt as versions are added. Our tree grows on every new version, and binary lifting adds each version in O(log d). At this size a few microseconds is plenty.

**5. How did you check the tests were strong enough?**
Mutation testing again: I planted 22 bugs. Three survived. Two were code that could never matter, so I deleted it. One needed a missing test, for the preview of deleted text.

### Trade-offs we rejected

- **One version per keystroke:** simplest, but about double the memory and a cluttered tree.
- **Time-only grouping** (save every N seconds): cheaper to code, but splits words in half and merges unrelated edits.
- **Storing full text per version:** O(1) reads but O(n) memory per version; the rope already gives O(1) access.
- **Euler tour + sparse table:** O(1) LCA but static; see question 4.
- **Hash-consing:** see DECISIONS.md, number 16.

## Phase 3: diff, merge, time search and blame

### The key idea: birth stamps

Every rope node remembers the version that created it (its **birth stamp**). Version ids only grow, and a child's rope is built from its parent's by path copying. So:

> If A is an ancestor of B, any node of B born no later than A **must be a node of A**.

That turns "which parts did not change?" into a number comparison. To compare A with its descendant B:

1. Walk B from the root. Stop at any node with birth ≤ A: that whole subtree is shared. Remember it.
2. Walk A. Stop at those remembered nodes.
3. What lies between consecutive shared subtrees is what changed.

```
B:  [shared X] [new leaf "dog "] [shared Y]        ← stopped at X and Y without opening them
A:  [shared X] [old leaf "cat "] [shared Y]
             ⇒ change: "cat " → "dog "
```

Only nodes on edited paths are visited. In the benchmark, a typical parent → child diff of a 1 MB document visited **48 nodes**.

### Making it precise: Myers

A changed region is leaf-sized (up to 256 characters). To find the exact words, we run **Myers' O(ND) algorithm** inside it. N is the length; D is the number of edits.

Picture a grid with A along one axis and B along the other. Moving right deletes, moving down inserts, and moving diagonally is free when the characters match. Myers explores 0 edits, then 1, then 2, and for each diagonal keeps only the furthest point reached. The first time it reaches the corner, D is the minimum. Because each region is small, D and N are small too.

### Different branches: go through the common ancestor

For A and B on different branches, find their lowest common ancestor L (binary lifting, Phase 2). L→A and L→B are each ancestor diffs. Put both lists of changes on L's ruler and group those that overlap or touch into **regions**:

```
L:   the cat sat on the mat
A:   the dog sat on the mat         (changed "cat")
B:   the cat sat on the rug         (changed "mat")
regions in L:   [cat] only A      [mat] only B
```

- **Diff A → B** reads each region's text in A and in B.
- **Merge** decides per region:

| Who changed it | Result |
|---|---|
| Only one side | Take that side |
| Both, identically | Take it once (as Git does) |
| Both, differently | Conflict: the user picks ours, theirs, both, or new text |

**Merging the same branch twice.** The base must be the *last merge*, not the original split. Otherwise, changes merged earlier look new again and can conflict with later edits. A merge version has two parents, so `mergeBase` follows both. Parents always have smaller ids than children, so it scans ids downwards and stops at the first version reached from both sides.

### Search through time

To find "when did *needle* appear?", the slow way scans every version in full.

The fast way: a match that an edit could create or destroy must lie entirely within q−1 characters of that edit, where q is the query length. So:

```
count(child) = count(parent) + [matches in the windows around its edits, after]
                             − [matches in the same windows, before]
```

Windows that overlap are joined first, so no match is counted twice. Every version needs only a few small searches.

### Time blame

Each leaf stores who wrote its characters as runs, for example `[v3 × 12, v7 × 5]`. Blame walks the requested range and joins neighbouring runs. Merges copy text **with** its runs (`replaceFrom`), so blame still names the real author.

### Complexity

n = characters, k = edited spots between two versions, M = leaf size (256), q = query length, V = versions, D = edits inside a region.

| Operation | Time | Why |
|---|---|---|
| Ancestor diff, raw | O(k log n) | Only edited paths are walked; shared subtrees are skipped whole |
| Refining one region | O((M + D) · D) in the worst case, typically tiny | Myers on a region of about one or two leaves |
| Diff across branches | O(log d) for the LCA + both ancestor diffs | Two ancestor diffs, then a linear pass to line them up |
| Myers alone on two full texts | O((N + M) · D) | The baseline we compare against |
| Plan merge | O(V) worst case for the merge base, then same as diff | Scan ids downwards for the base; then the same regions, plus a decision per region |
| Time search over all versions | O(n) for version 0, then per version O(k log n + k(M + q)) | Only windows around edits are searched |
| Blame of a range | O(log n + leaves in range + runs) | Walk the range, join runs |

### 5 interview questions

**1. How is your diff faster than Myers?**
Myers must at least scan both texts, which is O(n) for 1 MB. Mine knows which subtrees are shared, using birth stamps, and skips them, so it only runs Myers inside the regions that changed. A parent → child diff of a 1 MB document took about 0.1 ms against about 2 ms for Myers. Random pairs took about 3 ms against about 400 ms, and Myers gave up on 16 of 40 pairs.

**2. Is your diff as good as Myers?**
For parent → child it found exactly the same number of edits (776 against 776). Across distant versions it was 0.8% larger, because regions are aligned on shared subtrees first rather than globally. A property test checks that my diff is never *smaller* than Myers' minimum, which would mean one of them is wrong.

**3. Why is the birth-stamp rule true, and when would it break?**
A child's rope is made from its parent's by path copying, and new nodes get the child's id. Ids only grow. So a node with an old stamp in B was inherited along B's ancestry. If it was born before A, and A is on that ancestry, it was in A. It would break if we reused nodes from elsewhere, for example by hash-consing. That is why we skipped hash-consing.

**4. How do you count matches in every version without scanning each one?**
Each version's count is its parent's plus a delta. Only matches within q−1 characters of an edit can change, so I count inside those windows before and after. Overlapping windows are merged to avoid double counting; a planted bug that removed the merging was caught by a test. It was about 220–430× faster across 7,652 versions.

**5. How does your three-way merge decide conflicts?**
It finds the newest version both sides already include, counting earlier merges, and lines up both sides' changes on that version's text. A region changed by one side is taken, and identical changes are taken once. Different changes to the same or touching region are conflicts, resolved explicitly: ours, theirs, both, or new text. Merged text keeps its original authors for blame.

### Trade-offs we rejected

- **Myers on whole texts:** simplest, but O(n) per diff even for one keystroke, and it gives up on distant versions.
- **Line-based diff (like Git):** prose paragraphs are long lines, so changes are far too coarse.
- **Patience or histogram diff:** good for code with unique lines. Prose has few unique anchors, and our shared subtrees already act as anchors.
- **Conflict markers in the text:** they would pollute history and blame.
- **One ancestor query for everything:** diff needs the first-parent ancestor, because birth stamps depend on it. Merge needs the newest version both sides include, through any parent. Using the first for both gave false conflicts on repeated merges (decision 38).

## Phase 4: saving locally

### The idea in simple words

In memory, versions share rope nodes. We want the **same sharing on disk**, so saving version 5,000 doesn't rewrite the whole document.

Each node becomes one small record with a number:

```
node 17: leaf    { birth: 3, text: "the cat ", runs: [3, 8], hash: … }
node 18: branch  { birth: 3, left: 12, right: 17, hash: … }
version 3:       { root: 18, rootHash: …, parents: [2], … }
```

The writer remembers which nodes are already stored. To save, it walks each changed version's tree and **stops at stored nodes**, so only new nodes are written. That's the same trick as the diff, applied to storage. Measured: an autosave after 10 keystrokes writes about 41 nodes in about 0.35 ms.

### Crash safety

The new nodes, changed versions and document summary go into **one IndexedDB transaction**. It's all or nothing: a crash leaves either the old state or the new one.

The writer is only told "these are saved" **after** the transaction commits. If it fails, nothing is marked, and the next save collects everything again. Tests force a failure in the middle of a write and at commit time, then check that nothing half-written remains.

### Trust nothing when loading: Merkle hashes

Data on disk can be damaged by bugs, disk errors or manual editing. The loader checks types, leaf sizes, origins, balance, cycles and stamps.

But **fuzzing found a hole**. If a child pointer changes to *another valid node*, every check passes and the text is silently wrong. The fix is a **Merkle hash**:

```
leaf hash   = H(stamp, origins, text)
branch hash = H(stamp, left child's hash, right child's hash)
version stores its root's hash
```

On load, hashes are recomputed bottom-up and compared. A change anywhere below changes every hash above it, up to the version's root hash. It's the same idea Git uses for commits.

### Recovering from damage

Version ids are also birth stamps, so they can't be renumbered. The loader keeps versions 0, 1, 2 … up to the first bad one and reports the rest. The dropped records are moved to a **quarantine** store before deletion, so nothing is destroyed silently.

### Complexity

V = versions, n = document length, N = stored nodes.

| Operation | Time | Why |
|---|---|---|
| Autosave | O(V) + O(new nodes) | Finds changed versions by object identity, then walks only new nodes |
| First save / export | O(N) | Every node once |
| Load | O(N) | Every node built and hash-checked once; shared nodes are built once and reused |
| Compact (remove unused nodes) | O(N) | Mark the nodes reachable from versions, delete the rest |
| Storage size | O(N), about 1.7 KB per version here | Instead of O(V · n) for full copies |

### 5 interview questions

**1. How do you store thousands of versions without storing thousands of documents?**
Each rope node is a record with an id, and versions point at their root's id. Since versions share nodes in memory, they share records on disk. A save walks only nodes not yet stored. 7,619 versions of a 1 MB document took 12.6 MB instead of about 7.6 GB.

**2. What happens if the browser crashes during a save?**
A save is one IndexedDB transaction, so it either fully happens or not at all. The writer marks nodes as saved only after the transaction commits, so a failed save is retried in full. Tests force failures mid-write and at commit.

**3. Why Merkle hashes?**
Fuzz testing found that a pointer changed to another valid node passes every structural check and gives silently wrong text. Each node's hash covers its children's hashes, so any change below shows up at the version's root hash. It costs O(1) per new node when saving.

**4. Why not just store edit operations (an operation log)?**
A log is smaller, but opening an old version means replaying operations, and one damaged entry corrupts everything after it. Storing nodes lets the loader rebuild any version directly, and the integrity checks are local to each node.

**5. What did testing find in this phase?**
Four real problems:
- the hash hole above
- loading a second copy made `save` use the wrong writer
- after recovery, dropped versions could reappear under wrong parents
- some IndexedDB code relied on behaviour older Safari doesn't guarantee

Planted bugs then found 9 more gaps, and 25 of 25 are now caught.

### Trade-offs we rejected

- **Saving full text per version:** simple, but about 600× bigger here.
- **An operation log:** smaller, but slow to open old versions and fragile to damage.
- **SHA-256:** stronger, but asynchronous in browsers and slower. We need to detect accidents, not attackers.
- **Renumbering versions after damage:** impossible, because ids are birth stamps that diff and search rely on.
- **A custom binary format:** gzip gets 13.3 MB down to 2.3 MB already.

## Phase 5, part 1: the editor

### The idea in simple words

The engine already knew how to keep every version. This part gives it a face: a writing area, and a **map** where each branch is a coloured line and each version is a stop. Drag along a line and the text travels through time.

Three pieces talk to each other:

```
 editor (CodeMirror)  ⇄  History, live on the page  ⇄  worker (IndexedDB)
      shows text              decides everything          stores and checks
```

**Only the engine remembers.** When you type, the editor tells the engine what changed, and the engine makes or extends a version. When you jump to a version, the engine sends back just the difference.

### Example: one word, five events

Typing नमस्ते with an input method, the browser reports:

```
insert "n"  →  replace with "न"  →  "नम"  →  "नमस्"  →  "नमस्ते"
```

To the old engine, each replacement looked like a new edit: 5 versions for one word. Now all updates of one composition carry the same number, and the open version remembers where the word starts and ends. An update inside that range joins it. One word, one version.

### Why a worker, and why not for everything

JavaScript on a page has one main thread. If a task takes 100 ms, typing freezes for 100 ms. So slow work (reading and hash-checking a long document) runs in a **Web Worker**, a second thread.

But threads can only talk by messages, and every message takes a round trip. If each keystroke had to ask the worker, typing would lag. So the live history stays on the page, where an edit takes microseconds.

Handing the finished history over in one message would block the page while it is unpacked. So the worker sends records in pieces, and the page builds them in slices of at most 8 ms, letting the browser breathe in between.

### Laying out the map

Each line occupies a span: from the version it branched off, to its last version or last merge. Lines whose spans don't overlap can share a row. This is **interval partitioning**: take lines by start, and give each the first free row.

Zoomed out, 7,600 versions don't fit in 1,200 pixels. Versions are grouped in blocks of 1, 2, 4, 8 … ids, using the smallest block at least 10 px wide. Blocks start at fixed ids, so panning never changes the groups.

### Complexity

V = versions, L = lines, R = rows, n = document length, k = edits between two versions.

| Operation | Time | Why |
|---|---|---|
| Keystroke | O(log n) engine work | One path copied, as in Phase 1 |
| Jump | O(1) + O(k log n) | Switch the root, then diff to update the editor |
| Line of a version | O(1) | Stored when the version is added |
| Map layout | O(V + L·R) | One pass over versions, then the first free row per line |
| Stops on screen | O(L log V + versions in view) | Binary search per line, then group |
| Autosave | O(V) + O(new nodes) | As in Phase 4 |
| Open | O(N) for N nodes | Validated in the worker, rebuilt in slices on the page |

### 5 interview questions

**1. How do you keep the editor and your engine in step?**
The engine is the only source of truth. CodeMirror's own undo is switched off. Edits become engine versions, and versions come back as diffs. Both count text the same way: UTF-16 units, with `\n` as the only line end. A property test makes random edits, compositions and jumps, and checks that both texts are always equal.

**2. Why not run the whole engine in a Web Worker?**
Every keystroke and every step of a drag would wait for a message round trip. Engine edits take microseconds, so they belong on the page. Reading and validating a long document takes seconds, so that belongs in the worker.

**3. What happens if the same document is open in two tabs?**
Version ids are consecutive numbers, so two writers would both create version 100. The first tab takes a Web Lock. The second finds it taken, opens read-only, and can take over once the first closes, after loading the newest version.

**4. How do you draw thousands of versions smoothly?**
Only what is on screen is drawn, and stops closer than 10 px are merged. The groups are fixed blocks of ids whose size depends only on the zoom. In Chrome, with 7,600 versions, the longest task while dragging was 5.3 ms.

**5. What if saving fails?**
Nothing is marked as saved until the worker confirms it, so the next attempt includes everything. Retries wait 2, 4, 8 and up to 60 seconds. The page says so, offers a copy to download, and warns before the tab closes. Going back to the document list doesn't lose anything either: the document stays open in the background until it is saved.

### What testing found

- A stop on a nearby line could grab the pointer during a drag, and the page moved under the pointer when the text got shorter. Both were seen in the mockup and designed out.
- Two short branches sharing a row could land on the same spot when zoomed out. A property test found it.
- The text was meant to appear before the history had loaded, but didn't. Measuring the opening time exposed it.
- An independent review found 12 more problems, 11 of them reproduced by running the app. The worst: a damaged document could be recovered once and then never opened again, because its summary still pointed at a removed version. Each one now has a test that failed before its fix.
- 25 bugs were planted on purpose. 19 were caught at first; after new tests, all 25 are.

### Trade-offs we rejected

- **Everything in a worker:** never blocks, but adds delay to every key.
- **Replacing the whole text on a jump:** simpler, but slow for long documents, and it loses the caret and scroll position.
- **Letting the last tab win:** no waiting, but it silently loses writing.
- **Drawing the map on a canvas:** faster for huge scenes, but each stop would lose its place for keyboards, screen readers and tests. With grouping, SVG is fast enough.

## Phase 5, part 2: compare, search, word ages, merge

### The idea in simple words

The engine could already compare, search, trace and merge. This part puts those in front of the writer, and each one reads the same history:

- **Compare** shows what changed between any two stops on the map.
- **Search time** finds when a phrase appeared and when it went away.
- **Word ages** colours recent words in their branch's colour, fading to plain ink.
- **Merge** brings a branch in, asking only where both sides wrote in the same place.

### Example: one sentence, two right answers

Start with `It rained.` and add ` We ran.` at the end. A diff can describe that in two ways:

```
It rained.[ We ran.]      added after the full stop
It rained[. We ran].      added before the full stop
```

Both rebuild the right text. But to compare two branches, we diff each with their common ancestor and line the two up. If one branch says "after" and the other "before", the same place looks like two places. In our sample, a merge then asked about a sentence both branches shared, and keeping both wrote it twice.

The fix is to always pick the same answer: **slide every insertion or removal as far right as it can go.** It can move one word right when the word after it equals its own first word. Now both branches describe equal edits equally.

### A correct diff can still be hard to read

Two unrelated sentences share their spaces, so the shortest diff keeps every space and changes every word. The result is a word salad. For reading, two changes are joined when the text between them has no words, or is a word or three and shorter than the changes around it. The engine still uses the exact diff; only the screens use the tidy one.

### Searching between two frames

Searching 7,600 versions takes 45–97 ms in one go, which would drop several frames. But one version takes at most 0.3 ms, because only the text near its edit is searched. So the search works for 4 ms, lets the browser draw, and continues. New versions are picked up the same way, so the results follow your writing.

### Complexity

V = versions, n = document length, k = edits between two versions, c = characters on screen, m = changes found.

| Operation | Time | Why |
|---|---|---|
| Compare two versions | O(k log n), plus O(n) to read both texts | The diff skips shared nodes; the texts are needed to find paragraphs |
| Placing the changes alike | O(m log n) | At most 64 steps per change |
| Search all versions | O(V · k log n) | Each version costs only its own edit |
| Search after one key press | O(k log n) | Only the newest version is searched again |
| Ages of the words on screen | O(log n + runs) | Each leaf stores who wrote each run of characters |
| Merge preview | O(k log n), plus O(n) to show it | Same steps as the merge itself |
| Branches that can be merged | O(V) | One backwards pass marks everything already included |

### 5 interview questions

**1. How does your merge decide what is a conflict?**
It finds the newest version both branches include, and compares each branch with it. A place only one side changed takes that side. The same change on both sides is taken once. Different changes that overlap or touch are a conflict, and the writer decides.

**2. Two different diffs can both be correct. Why did that matter?**
A cross-branch comparison lines up two diffs made against a common ancestor. When they placed the same kind of insertion differently, shared text looked deleted and added again. I made the placement canonical, always as far right as possible, and compared neighbouring regions from different sides together. On 2,692 random pairs, comparisons longer than necessary fell from 404 to 52.

**3. How do you search thousands of versions without freezing the page?**
Each version's count is its parent's count plus what its edit added or removed, so only a small window is searched. The work is cut into 4 ms slices between frames. I first planned to run it in a worker, but measuring showed it wasn't needed, and a second copy of the history would have had to be kept in step.

**4. How can the preview of a merge be trusted?**
The preview and the merge are built from the same list of steps, and a property test checks on random histories that the preview spells exactly what the merge creates. Nothing is written until the last button.

**5. How do you know who wrote each word without storing it per character?**
Each leaf of the rope stores runs: "12 characters from version 8, then 5 from version 10". Splitting and joining leaves keeps the runs, and merging copies them. Asking for the words on screen walks to those leaves only.

### What testing found

- Planning this part exposed the merge problem above, before any screen existed. It had passed every earlier test, because each result was correct, only badly placed.
- The first compare screen showed the word salad. No test could have called that wrong; looking at the screen did.
- `lastIndexOf` treats a negative start as 0, which made a loop endless when a text began with a blank line. A property test hit it at once.
- An independent review found 12 problems. The worst: editing while a search was open could blank the whole page, because the list looked for a phrase that the last key press had just removed. No writing was lost. Now a missing match is expected, and a page that fails to draw says so and offers a way back. The review's 337,000 random histories found no lost or wrongly merged text.
- 24 bugs were planted on purpose. 20 were caught at first; after new tests, all 24 are.

### Trade-offs we rejected

- **Searching in the worker:** it needs a second copy of the history, kept in step with every key press, to save steps of 0.3 ms.
- **CodeMirror's merge add-on:** it brings its own diff, which the project's rules forbid.
- **Aligning two full editors side by side:** long paragraphs wrap differently on each side, so every line needs measured padding. A two-column grid of changed paragraphs lines up by itself.
- **Conflict markers in the text,** as Git writes them: they would become part of the history and of every word's age.

## Phase 5, part 3: the public pages

### The idea in simple words

This part is the front door: a start page where the headline itself travels back through its drafts, a page that shows the real tree of your document, the docs, and an app that opens without a connection.

Two ideas carry it:

- **Pages that are read and an app that is used are different things.** Reading pages are turned into HTML when the site is built, so they appear at once. The app is loaded only when someone needs it.
- **A picture must be true.** "Under the hood" draws the actual nodes of your document, not an illustration.

### Example: what the first visit downloads

Before this part, every page loaded the whole program:

```
before   one file of script, 229 KB compressed
after    start page: 146 KB in all, of which script 80 KB, fonts 53 KB, page and styles 12 KB
         the editor: only when the visitor reaches the live demo
```

The page's HTML already contains the text. Script arrives later and attaches itself to what is there, which is called **hydration**.

### Drawing two trees as one

Two versions share most of their nodes, so drawing two separate trees would hide the point. The picture places version A's tree on the left. From version B it adds only the nodes A does not have, on the right, with lines reaching back to the shared ones.

A 1 MB document has about 8,000 nodes per version, far too many to draw. So the picture opens nodes from the top, **differing ones first**, until the space is full, and folds the rest into a number. The new path is therefore the last thing to disappear.

A short text has the opposite problem: up to 256 characters is a single node. The *magnified* view rebuilds the same versions with the same operations, in pieces of 16 characters. The page always says which view is shown.

### How a site works without a connection

A **service worker** is a script the browser keeps running between the page and the network. Ours stores every file of one build, and answers like this:

| Request | Answer |
|---|---|
| A page | The network, or the stored page if it takes longer than 2 seconds |
| A built file | The store. Its name contains a hash of its content, so it can never be out of date |
| Anything else | Left to the browser |

The hard part is updating. If a new build took over at once, an open tab could lose files it still needs. So a new build waits until the writer agrees, everything is saved first, and the files of the build before are kept for other tabs.

### Complexity

N = nodes in the whole history, T = nodes in two trees, d = nodes drawn.

| Operation | Time | Why |
|---|---|---|
| Counting all nodes | O(N) | Each version's walk stops at nodes already counted |
| Magnifying | O(V · k log n) | Every version's edits are applied again |
| Laying out two trees | O(T) once, then O(d) per try | The sets of nodes are remembered, because nodes never change |
| Answering a request offline | O(1) | A lookup in the set of stored files |

### 5 interview questions

**1. Why draw pages to HTML at build time instead of in the browser?**
The text shows before any script has run, so it is faster, works without JavaScript, and can be read by search engines. The pages are the same for everyone, so drawing them once, when building, costs nothing later.

**2. What is hydration, and what can go wrong?**
The browser attaches React to HTML that already exists. The first drawing in the browser must match that HTML exactly. Anything that depends on the visitor, such as the window's width or the time, has to wait until after it.

**3. How do you update an offline app safely?**
The new service worker installs next to the old one and waits. The page says an update is ready. On *Reload* it saves everything, and only if that worked does the new worker take over. A test removes the stored document first and checks that the reload is refused.

**4. Why can built files be served from the store for ever, but pages not?**
A built file's name includes a hash of its content: different content, different name. A page's address stays the same while its content changes, so the network is asked first.

**5. How do you make sure the website's claims are true?**
Every figure sits in one file. A test looks each one up in the benchmarks, and another scans the text of every page for anything that looks like a measurement.

### What testing found

- An independent review found 15 problems. The worst: if the demo's code could not be loaded, React removed the whole start page. Another: a page that stopped half way through loading stayed blank, because the time limit ended the download after the worker had already handed it over. Each reproducible one has a test that failed before its fix.
- Fixing one of them broke offline support completely: the service worker and the pages now shared a piece of code, which the build moved to a file of its own, and a service worker can't load that. The offline tests caught it at once.
- 21 bugs were planted on purpose. 18 were caught at first; after new tests, all 21 are.
- The first tree picture was wider than the page, so the new version was cut off. Seeing it led to folding just enough to fit.
- The check for unmeasured numbers accepted "2 ms" because "1.2 ms" contains it. A planted bug exposed that; now whole figures must match.
- Lighthouse showed a small jump of the text when the font arrived. Asking for the font together with the page removed it.

### Trade-offs we rejected

- **A framework for static sites:** it would bring its own router and build for four pages. About 70 lines of build code do it.
- **An animation library:** the headline and the diagram need a timer and one CSS animation.
- **An example tree that always looks good:** easier to lay out, but it would not be the reader's own data.
- **Letting an update take over at once:** simpler, but it can break other open tabs.

## Phase 6: measuring fairly

### The idea in simple words

"Fast" means nothing without "compared with what". So four ways to keep every version replay the same writing:

- **Full copies:** like saving a new file every time. Opening is instant, space is enormous.
- **A list of changes:** like a recipe. Tiny, but to see an old version you have to undo or redo every step on the way to it.
- **Changes with a copy every 100 versions:** the recipe with photos on the way. Never more than 100 steps.
- **Rootline:** versions share the pieces they have in common.

None of them wins everywhere. It is a trade between space and time. A well-written list of changes is very hard to beat: at 1 MB and 10,000 versions it needs about a ninth of Rootline's memory, and still opens any version within one frame.

### How a benchmark fools you

| Trap | What we did |
|---|---|
| The first runs are slow, because JavaScript optimises code while it runs | Every process warms up on other data |
| Memory still holds rubbish from before | A new process for each measurement, and cleaning up until nothing more is freed |
| The program frees something of its own while you measure | Keep it from doing so, and refuse a reading below what the method must hold |
| The sample text is unusual | Plain letters: one emoji doubles the size of every full copy |
| The same method always goes first, or always when the laptop is hot | The order is shuffled on each run |
| Another program is working | Wait until the machine is quiet, and discard a run that ended while it was busy |
| One lucky run | Five runs, shown as the median with the lowest and highest |
| The rival is written badly | Tests check how each simple method works, and someone else reviews it |
| The compressor is blind | Gzip remembers 32 KB. Sizes are also given with brotli, which remembers 16 MB here |

### Complexity

n = length of the text, V = versions, k = pieces touched by an edit, d = steps to the newest version or the start, whichever is nearer, m = letters between one edit and the next.

| | Rootline | Full copies | List of changes | Changes + copy every 100 |
|---|---|---|---|---|
| Space | O(n + V · k log n) | O(V · n) | O(n + V · k) | O(n + V · k + V · n / 100) |
| Reach an old version | O(1) | O(1) | O(n + d · m) | O(n + 100 · m) |
| Read its whole text | O(n) | already there | included above | included above |

### 5 interview questions

**1. When would you not use Rootline's method?**
When old versions are rarely opened. A list of changes is far smaller and much simpler, and it searches faster too. And when documents are small and versions few, full copies are fine.

**2. Why the median and not the average?**
One interruption can make a single run ten times slower, and the average moves with it. The median doesn't. The range is shown too, so a reader sees how steady the result is.

**3. How do you know your comparison isn't unfair?**
All methods must give the same texts. Tests check that each rival does no needless work. Bugs that favour Rootline were planted on purpose, to see whether the tests notice. That was not enough: an independent review still found the list of changes badly written. It was rewritten, everything was measured again, and the old claims were withdrawn.

**4. Why is a scale where each step is ten times the last right for these charts?**
The values run from about a megabyte to more than a gigabyte. On an ordinary scale everything but the largest would lie flat on the axis. The price is that differences look smaller than they are, so the pages say what a step means.

**5. How do you measure memory in JavaScript?**
Ask for a full clean-up, read the heap and what lies outside it, build the data, clean up and read again. In a fresh process, because anything left from before spoils it. A second program, sharing no code with the first, checks Rootline's figure. And compare the reading with what the data must take at least: that is how we found that ours was wrong.

### What testing found

- Six planted bugs that made the *other* methods look worse, or Rootline better, passed all tests at first. Checking only for right answers doesn't notice slow ones. All are caught now.
- The first version of those new tests failed now and then on a busy laptop. Averages were to blame; the fastest of eight tries is steady.
- The first full run said that a list of changes used *less than nothing*. Node had thrown away 4 MB of its own code during the build. A small error of that kind would have gone unnoticed; only the impossible one gave it away. Now every reading is compared with the least the method must hold.
- **The most impressive result was a mistake.** Rootline seemed to open old versions a thousand times faster than a list of changes, because our list built a whole new text at every step. Editing one text in place brought that down to about 3 times for ordinary writing. When a result looks too good, look at the rival first.
- Gzip made compressed full copies look huge: 353 MB for 1,000 versions of 1 MB, against 37.3 KB with a compressor that remembers more. That measured the compressor, not the method.
- Making a real copy of a text through JSON was up to five times slower than needed. It made every simpler method look slow at editing, and no test for right answers could notice.
- Our own estimate of the space used in the browser was too low: 12.6 MB of records take 32.0 MB in Chrome.
- The charts' tables could not be scrolled with the keyboard, and on phones a popup covered the marks. One was found by the accessibility check, the other only by looking.
- The charts made the start page download code it never uses. The test for its size caught that.

### Trade-offs we rejected

- **Leaving out the list of changes:** the table would look better and the reader would be misled.
- **An average score for each method:** it hides the trade, which is the whole point.
- **Measuring at once and noting that the laptop was busy:** a warning doesn't repair a number.

## Phase 7: going live

### The idea in simple words

A website is files on someone else's computer. Every push to `main` makes Vercel build the site and put the new files online. That is quick, and it means that a mistake is online quickly too. So the build first runs the type check and the tests of the engine and the website, and publishes nothing if one fails. The browser tests run on the laptop, before the push.

### Example: what a browser may keep

| File | Rule | Why |
|---|---|---|
| `/assets/app-3f9c.js` | Keep for a year | Its name contains a hash of its content. Another content has another name |
| `/`, `/docs` | Ask each time | The address stays the same while the content changes |
| `/sw.js` | Ask each time | It decides which version a visitor gets. Kept by mistake, it would hold them on an old one |

### A promise with a second lock

The site says that writing never leaves the device. A **Content Security Policy** is a header that tells the browser what a page may do. Ours has `connect-src 'self'`: the page's code may only connect to its own address, so a bad library could not quietly send the text away in the background. A test tries it and is stopped. It is a second lock, not a complete one: the policy doesn't stop a page from opening another address with text in it. The real reason nothing is sent is that the code never does it, and a test watches a whole session for that.

One small script in the page sets the dark theme before anything is drawn. The policy forbids such scripts, except the one whose hash it names. If someone changes the script and forgets the hash, a test fails before the site is published.

### 5 interview questions

**1. How do you stop a broken version from going live?**
The host runs the type check and the tests of the engine and the website before it builds. If anything fails, nothing is published and the last good version stays online. The very first try was stopped that way.

**2. What is a Content Security Policy?**
A list, sent with the page, of where scripts, styles and connections may come from or go to. The browser blocks everything else. It limits the damage of a mistake, but it is not a wall: `connect-src` covers requests by code, not links to other pages.

**3. What happens to someone who is writing during an update?**
Nothing, until they agree. The new version waits in the background, everything is saved first, and only then does the page reload. Tabs that don't switch keep working, because the files of the version before are kept.

**4. Why test on the real site, if everything passes on your own computer?**
Because the network is different. On the laptop every request is answered at once. On the real site about 3 in 200 were never answered, and the copy for offline use waited for ever.

**5. Why test in several browsers?**
They follow the same standards but differ in timing. In Safari's engine, the very first visit was sometimes taken for an update.

### What testing found

- **The word under the mouse changed on the way to its button.** The old test moved the mouse in one jump and never noticed. A person passes over other words. The new test moves like a person.
- **A first visit was taken for an update** in Safari's engine, in 10 of 16 tries. Only a worker that follows another one counts as an update now.
- **A request that hangs is not a request that fails.** Trying again after an error doesn't help when the error never comes. Now the missing files are asked for again when nothing at all has arrived for 15 seconds.
- **The first repair was worse than the fault for some.** It gave each file its own time limit. On a 2G line, files that were only waiting for their turn ran out of time, and the offline copy never got finished. An independent review found that by slowing the network down.
- **A missing file was remembered for a year,** because the host sends the same caching rule with "not found". The offline worker now goes past that memory.
- **A test that passes before the fix proves nothing.** The first test for the point above did. It was rewritten until it failed without the fix.
- **The host looked in the wrong folder.** It had chosen a folder by itself when the project was imported. The first explanation, that it changes our settings file, was a guess and wrong.

### Trade-offs we rejected

- **Analytics:** it would be useful to know how many people visit, but the site promises that nothing is sent.
- **Publishing by hand:** it feels safer, but gets forgotten. Checks that always run are better.
- **Letting updates in at once:** simpler, but it can interrupt someone in the middle of a sentence.

## TTE stage 6: what became of each line

### The idea in simple words

A history knows texts. People ask about lines: how often did this one change, when did that one go? A difference between two versions says "these three lines became those four", but not which became which. So lines are paired. Two lines are the same line if they share at least half of their words, and pairs may not cross.

### Example

| Before | After | What happened |
|---|---|---|
| `push(item) {` | `push(item, priority = 0) {` | 2 of 4 words shared, counted twice: 2 × 2 / (2 + 4) = 0.67. The same line, changed |
| `get size() {` | | No partner: deleted |
| | `let job` | No partner: new |

Finding the best pairs is the problem of the longest common subsequence, with a score for each pair instead of a yes or no. It takes a table of old lines times new lines, so very large changes are paired by place instead.

A deleted line is kept in a list on the line that followed it. When lines move, it moves along. That is how it can be shown where it used to be.

### Complexity

One pass costs O(lines) for each point that changed the file, plus old × new lines inside each changed place.

### Interview questions

**1. Why not follow lines through every step?**
Typing `const` makes steps with half a word. Each would look like a deleted line. The points of the timeline are what a person would call one change.

**2. How is it kept from freezing the page?**
It works in slices of a few milliseconds and lets the browser draw in between. If something is typed meanwhile, the result no longer fits the text, so it is thrown away and started again.

**3. How are ages known for each word?**
Every piece of the rope remembers which version wrote each character. Nothing has to be compared.

### What testing found

- **Your place was lost.** After a look at the past, the caret stood where the last change was. It has been so since stage 4, and only a test for the Studio asked.
- **A tap did nothing** in Code DNA, because the column was read from the last movement of a mouse. Phones have none.
- **Two colours were too close** for colour-blind readers, found by a program and not by eye.
- **Lines came back in another place than they were shown.** The code editor reuses a drawn block if it is told that nothing changed, and one difference was missing from that question. An independent review found it.
- **The layer fell silent during slow typing.** A step that is still being typed changes its text but not its number, and the number was all that was looked at.
- **A shortcut needs its own random test.** Going on from an earlier result made a change to a large file hundreds of times cheaper. It also broke when going back one moment and then on again. The first random test only went forwards.

## TTE stage 7: running code that nobody checked

### The idea in simple words

Code in a project can come from anywhere, so running it must not be a risk. The browser already has the walls that are needed. They only have to be put up in the right order: a **frame without an origin** has no access to what the site has stored. A **policy** of its own takes the network away. A **worker** inside it can be ended at any time.

### Example

| The code does | What stops it |
|---|---|
| `indexedDB.open('rootline')` | The frame has no origin, so the browser refuses |
| `fetch('https://…')` | Its policy has `connect-src 'none'` |
| `while (true) {}` | It runs in its own thread, and is ended after 5 seconds |
| `postMessage({ result: … })` | The result comes through a private channel that the code never sees |

### Finding the step that broke it

With 5,000 steps, trying each would take minutes. If the last one fails, go back 1, 2, 4, 8 … steps until one works. Then halve the distance between the last that worked and the first that did not. That takes about 2 · log₂ n runs, at most 26 for 5,000 steps if it broke once. It is the idea of `git bisect`, without having to know a good version first.

It assumes one break. With more, it still ends at two neighbours of which the first worked and the second did not, and that is all the page claims.

### Interview questions

**1. Why not just use a Web Worker?**
A worker of the page has the page's origin. It could read and delete every project. Removing the dangerous functions works until one is forgotten.

**2. How does the frame get the code?**
By a message. Each module becomes a blob address, and imports are pointed at the addresses of the modules made before. So a file must be made after everything it imports.

**3. What can still go wrong?**
Code that fills the memory can end the tab. So everything typed is saved before a run.

### What testing found

- **Module workers don't start in such a frame in Chrome.** A classic worker that imports a module does. That was tried in three browsers before anything was built on it.
- **An endless self-call ends with an error in two browsers and never in WebKit,** which reuses the same frame for a call at the end of a function, as the standard says. The time limit catches it.
- **One hostile line took the whole page down.** The code can replace `slice`, and then a list arrives where text should be. Checks beside the code prove nothing. Now they are made outside, where it cannot reach. An independent review found this, and thirteen other faults.
- **“It ended without an error” was said too early.** Only timers were counted, so an error after an `import()` was never seen, and the run was recorded as good.
- **The colour test passed while every new theme looked like the old one.** The numbers were right, but another rule was stronger. Now a browser test asks for the colour that is really on screen.
- **“Running”, and nothing ran.** On the live site, a download that is needed first was never answered. The page waited for ever and Stop did nothing. The first explanation was a guess about threads, and a test that tried a hundred times disproved it. What was on the screen of the failed run told the truth.
- **Visible was not drawn.** If a file of the page never arrives, a message in the page says so. In WebKit the message counted as visible, and the screen stayed blank: a stylesheet held back every drawing. Counting the drawn frames showed it, and a recording proved the repair.
